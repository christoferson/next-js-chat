// Application stack: VPC, ECS Fargate, ALB (locked to CloudFront), CloudFront,
// Cognito, ECR, Secrets, IAM. Construct usage per aws/docs/cdk/constructs-used.md.
import * as cdk from "aws-cdk-lib";
import { Duration, RemovalPolicy, SecretValue } from "aws-cdk-lib";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ecr from "aws-cdk-lib/aws-ecr";
import * as ecs from "aws-cdk-lib/aws-ecs";
import * as ecsPatterns from "aws-cdk-lib/aws-ecs-patterns";
import * as elbv2 from "aws-cdk-lib/aws-elasticloadbalancingv2";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as iam from "aws-cdk-lib/aws-iam";
import * as logs from "aws-cdk-lib/aws-logs";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import * as cr from "aws-cdk-lib/custom-resources";
import type { Construct } from "constructs";

const VOICE_MODEL_ID = "amazon.nova-2-5-sonic";
// Global cross-region inference profiles only; keep in sync with lib/models.ts.
const TEXT_MODELS_ALLOWED = [
  "global.anthropic.claude-sonnet-5-5",
  "global.anthropic.claude-opus-5-5",
  "global.anthropic.claude-fable-5-2",
  "global.anthropic.claude-haiku-5-5",
  "global.amazon.nova-2-lite-v1:0",
  "global.amazon.ergo-1.0",
  "global.openai.gpt-6.3-astra",
  "global.openai.gpt-6.2-sol",
  "global.openai.gpt-6.1-terra",
  "global.openai.gpt-6-luna",
  "global.xai.grok-4.7",
  "global.moonshotai.kimi-k3.1",
];
const TEXT_MODEL_DEFAULT = TEXT_MODELS_ALLOWED[0];

export class AppStack extends cdk.Stack {
  public readonly service: ecs.FargateService;
  public readonly containerName: string;
  public readonly ecrRepo: ecr.Repository;

  constructor(scope: Construct, id: string, props: cdk.StackProps) {
    super(scope, id, props);

    const cognitoDomainPrefix = this.node.getContext("cognitoDomainPrefix") as string;

    // --- Networking -------------------------------------------------------
    const vpc = new ec2.Vpc(this, "Vpc", {
      // Pinned AZs (not maxAzs) to avoid a synth-time DescribeAvailabilityZones
      // context lookup — local deploy credentials lack ec2:Describe*.
      availabilityZones: ["us-east-1a", "us-east-1b"],
      natGateways: 1, // internal tool; one NAT is enough (spec: small scale)
      subnetConfiguration: [
        { name: "public", subnetType: ec2.SubnetType.PUBLIC },
        { name: "private", subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS },
      ],
    });

    // Keep Bedrock traffic on the AWS network (spec §9 optional endpoint).
    vpc.addInterfaceEndpoint("BedrockRuntimeEndpoint", {
      service: ec2.InterfaceVpcEndpointAwsService.BEDROCK_RUNTIME,
    });

    // --- Secrets ----------------------------------------------------------
    // Auth.js JWT encryption secret.
    const authSecret = new secretsmanager.Secret(this, "AuthSecret", {
      description: "AUTH_SECRET for Auth.js session JWEs",
      generateSecretString: { passwordLength: 44, excludePunctuation: true },
    });

    // Secret CloudFront injects as X-Origin-Verify; ALB only forwards on match.
    const originVerifySecret = new secretsmanager.Secret(this, "OriginVerifySecret", {
      description: "X-Origin-Verify header value (CloudFront -> ALB)",
      generateSecretString: { passwordLength: 44, excludePunctuation: true },
    });
    // Listener rules & CloudFront custom headers need the literal value at synth;
    // unsafeUnwrap renders the CFN dynamic reference (resolved at deploy, not in
    // the template as plaintext).
    const originVerifyValue = originVerifySecret.secretValue.unsafeUnwrap();

    // --- Cognito ----------------------------------------------------------
    const userPool = new cognito.UserPool(this, "UserPool", {
      selfSignUpEnabled: false, // admin-created users only (spec §3)
      signInAliases: { email: true },
      passwordPolicy: {
        minLength: 12,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
      },
      removalPolicy: RemovalPolicy.RETAIN,
    });
    // Suffix with the account id for global uniqueness without committing it.
    userPool.addDomain("HostedUiDomain", {
      cognitoDomain: { domainPrefix: `${cognitoDomainPrefix}-${this.account}` },
    });

    // --- ECR + task definition -------------------------------------------
    this.ecrRepo = new ecr.Repository(this, "EcrRepo", {
      repositoryName: "next-js-chat",
      imageScanOnPush: true,
      lifecycleRules: [{ maxImageCount: 20 }],
      removalPolicy: RemovalPolicy.RETAIN,
    });

    const cluster = new ecs.Cluster(this, "Cluster", { vpc });

    const taskDefinition = new ecs.FargateTaskDefinition(this, "TaskDef", {
      cpu: 512,
      memoryLimitMiB: 1024,
    });

    // Least-privilege Bedrock access (CLAUDE.md checklist): both invoke actions,
    // scoped to the exact models/profiles in use. Global inference profiles route
    // to any region, so foundation-model ARNs are region-wildcarded
    // (aws/docs/bedrock-runtime/inference-profiles.md).
    taskDefinition.taskRole.addToPrincipalPolicy(
      new iam.PolicyStatement({
        actions: [
          "bedrock:InvokeModel",
          "bedrock:InvokeModelWithResponseStream",
          "bedrock:InvokeModelWithBidirectionalStream",
        ],
        resources: [
          `arn:aws:bedrock:${this.region}::foundation-model/${VOICE_MODEL_ID}`,
          // `*` region also matches the region-less ARN global profiles resolve to.
          ...TEXT_MODELS_ALLOWED.map(
            (profile) =>
              `arn:aws:bedrock:*::foundation-model/${profile.replace(/^global\./, "")}`
          ),
          ...TEXT_MODELS_ALLOWED.map(
            (profile) =>
              `arn:aws:bedrock:*:${this.account}:inference-profile/${profile}`
          ),
        ],
      })
    );

    // Bedrock Mantle (OpenAI Responses API page, /api/mantle-chat) authorizes inference as
    // bedrock-mantle:CreateInference (aws/docs/bedrock-runtime/mantle-responses-api.md).
    // TODO: scope the resource once the Mantle resource ARN format is confirmed.
    taskDefinition.taskRole.addToPrincipalPolicy(
      new iam.PolicyStatement({
        actions: ["bedrock-mantle:CreateInference"],
        resources: ["*"],
      })
    );
    // Built-in Web Search tool on the Mantle page, with external_web_access: false, so no
    // bedrock-websearch:ExternalWebAccess (aws/docs/bedrock-runtime/web-search.md).
    // TODO: scope the resource (ARN format in security-web-search.html, not cached).
    taskDefinition.taskRole.addToPrincipalPolicy(
      new iam.PolicyStatement({
        actions: ["bedrock-websearch:InvokeSearch", "bedrock-websearch:InvokeFetch"],
        resources: ["*"],
      })
    );

    // Placeholder Cognito app-client wiring happens below (needs CloudFront domain);
    // container env that doesn't depend on the distribution goes here.
    this.containerName = "web";
    const container = taskDefinition.addContainer(this.containerName, {
      image: ecs.ContainerImage.fromEcrRepository(this.ecrRepo, "bootstrap"),
      logging: ecs.LogDrivers.awsLogs({
        streamPrefix: "web",
        logGroup: new logs.LogGroup(this, "AppLogs", {
          retention: logs.RetentionDays.ONE_MONTH,
          removalPolicy: RemovalPolicy.DESTROY,
        }),
      }),
      portMappings: [{ containerPort: 3000 }],
      environment: {
        AWS_REGION: this.region,
        PORT: "3000",
        BEDROCK_VOICE_MODEL_ID: VOICE_MODEL_ID,
        BEDROCK_TEXT_MODEL_DEFAULT: TEXT_MODEL_DEFAULT,
        BEDROCK_TEXT_MODELS_ALLOWED: TEXT_MODELS_ALLOWED.join(","),
        DEFAULT_SYSTEM_PROMPT: "You are a helpful general-purpose assistant.",
        VOICE_INPUT_SAMPLE_RATE: "16000",
        VOICE_OUTPUT_SAMPLE_RATE: "24000",
        DEFAULT_VOICE_LANGUAGE: "en",
        VOICE_LANGUAGE_MODE: "manual",
        AUTH_TRUST_HOST: "true", // required behind CloudFront/ALB (Auth.js v5 docs)
        AUTH_COGNITO_ISSUER: `https://cognito-idp.${this.region}.amazonaws.com/${userPool.userPoolId}`,
      },
      secrets: {
        AUTH_SECRET: ecs.Secret.fromSecretsManager(authSecret),
        ORIGIN_VERIFY_HEADER_VALUE: ecs.Secret.fromSecretsManager(originVerifySecret),
      },
    });

    // --- ALB (created explicitly so ONLY the locked-down SG is attached; the
    // pattern's auto-created ALB keeps an extra 0.0.0.0/0 security group) -----
    const albSg = new ec2.SecurityGroup(this, "AlbSg", {
      vpc,
      description: "ALB ingress restricted to CloudFront origin-facing prefix list",
      allowAllOutbound: true,
    });
    const loadBalancer = new elbv2.ApplicationLoadBalancer(this, "Alb", {
      vpc,
      internetFacing: true, // required for classic CloudFront origin (spec §9)
      securityGroup: albSg,
      // Long-lived voice WebSockets: raise well past the 30s app keepalive.
      idleTimeout: Duration.seconds(300),
    });

    // --- Fargate service ----------------------------------------------------
    const fargate = new ecsPatterns.ApplicationLoadBalancedFargateService(
      this,
      "Service",
      {
        cluster,
        taskDefinition,
        desiredCount: 1,
        loadBalancer,
        openListener: false, // don't add 0.0.0.0/0 to our SG
        minHealthyPercent: 100,
        healthCheckGracePeriod: Duration.seconds(60),
        // Bootstrap-friendly: don't fail stack creation while the ECR repo only
        // has the bootstrap image; the pipeline drives real deployments.
        circuitBreaker: { rollback: true },
      }
    );
    this.service = fargate.service;

    fargate.targetGroup.configureHealthCheck({
      path: "/api/health",
      healthyHttpCodes: "200",
    });
    // Sticky sessions (defensive; WS pins to a task anyway — spec §9).
    fargate.targetGroup.setAttribute("stickiness.enabled", "true");
    fargate.targetGroup.setAttribute("stickiness.type", "lb_cookie");

    // Lock ALB ingress to CloudFront origin-facing servers only. The prefix-list
    // ID is region-specific; resolve it at DEPLOY time via a custom resource
    // (synth-time PrefixList.fromLookup needs ec2:Describe* on local credentials,
    // which this environment doesn't have).
    const cfPrefixListLookup = new cr.AwsCustomResource(this, "CfPrefixListLookup", {
      onUpdate: {
        service: "EC2",
        action: "describeManagedPrefixLists",
        parameters: {
          Filters: [
            {
              Name: "prefix-list-name",
              Values: ["com.amazonaws.global.cloudfront.origin-facing"],
            },
          ],
        },
        physicalResourceId: cr.PhysicalResourceId.of("cf-origin-facing-prefix-list"),
      },
      installLatestAwsSdk: false,
      policy: cr.AwsCustomResourcePolicy.fromSdkCalls({
        resources: cr.AwsCustomResourcePolicy.ANY_RESOURCE,
      }),
    });
    const cfPrefixListId = cfPrefixListLookup.getResponseField(
      "PrefixLists.0.PrefixListId"
    );
    albSg.addIngressRule(
      ec2.Peer.prefixList(cfPrefixListId),
      ec2.Port.tcp(80),
      "CloudFront origin-facing only"
    );

    // Origin-verify header enforcement: default action 403, forward only on match.
    const listener = fargate.listener;
    const cfnListener = listener.node.defaultChild as elbv2.CfnListener;
    cfnListener.defaultActions = [
      {
        type: "fixed-response",
        fixedResponseConfig: {
          statusCode: "403",
          contentType: "text/plain",
          messageBody: "Forbidden",
        },
      },
    ];
    new elbv2.ApplicationListenerRule(this, "OriginVerifyRule", {
      listener,
      priority: 10,
      conditions: [
        elbv2.ListenerCondition.httpHeader("X-Origin-Verify", [originVerifyValue]),
      ],
      action: elbv2.ListenerAction.forward([fargate.targetGroup]),
    });

    // --- CloudFront ---------------------------------------------------------
    const distribution = new cloudfront.Distribution(this, "Distribution", {
      comment: "next-js-chat (HTTPS via *.cloudfront.net)",
      defaultBehavior: {
        origin: new origins.LoadBalancerV2Origin(fargate.loadBalancer, {
          protocolPolicy: cloudfront.OriginProtocolPolicy.HTTP_ONLY, // no cert on ALB (v1)
          readTimeout: Duration.seconds(60),
          keepaliveTimeout: Duration.seconds(60),
          customHeaders: { "X-Origin-Verify": originVerifyValue },
        }),
        allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        // Dynamic app: no caching; forward all headers/cookies/query (auth,
        // streaming, WebSocket upgrade headers).
        cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
        originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER,
      },
    });

    // --- Cognito app client (needs the CloudFront domain) -------------------
    const appUrl = `https://${distribution.distributionDomainName}`;
    const userPoolClient = userPool.addClient("WebClient", {
      generateSecret: true,
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [
          cognito.OAuthScope.OPENID,
          cognito.OAuthScope.EMAIL,
          cognito.OAuthScope.PROFILE,
        ],
        callbackUrls: [`${appUrl}/api/auth/callback/cognito`],
        logoutUrls: [appUrl],
      },
    });

    // Cognito client credentials for the app, stored as one JSON secret.
    const cognitoClientSecret = new secretsmanager.Secret(this, "CognitoClientSecret", {
      description: "Cognito app client credentials for Auth.js",
      secretObjectValue: {
        clientId: SecretValue.unsafePlainText(userPoolClient.userPoolClientId),
        clientSecret: userPoolClient.userPoolClientSecret,
      },
    });
    container.addSecret(
      "AUTH_COGNITO_ID",
      ecs.Secret.fromSecretsManager(cognitoClientSecret, "clientId")
    );
    container.addSecret(
      "AUTH_COGNITO_SECRET",
      ecs.Secret.fromSecretsManager(cognitoClientSecret, "clientSecret")
    );
    container.addEnvironment("AUTH_URL", appUrl);

    // --- Outputs ------------------------------------------------------------
    new cdk.CfnOutput(this, "AppUrl", { value: appUrl });
    new cdk.CfnOutput(this, "AlbDns", { value: fargate.loadBalancer.loadBalancerDnsName });
    new cdk.CfnOutput(this, "UserPoolId", { value: userPool.userPoolId });
    new cdk.CfnOutput(this, "EcrRepoUri", { value: this.ecrRepo.repositoryUri });
    new cdk.CfnOutput(this, "ClusterName", { value: cluster.clusterName });
    new cdk.CfnOutput(this, "ServiceName", { value: this.service.serviceName });
  }
}
