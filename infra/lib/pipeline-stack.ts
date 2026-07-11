// CI/CD: existing CodeCommit repo -> CodeBuild (docker build+push, tests) -> ECS
// rolling deploy. Construct usage per aws/docs/cdk/constructs-used.md and
// aws/docs/codepipeline/pipeline-ecs.md.
import * as cdk from "aws-cdk-lib";
import * as codebuild from "aws-cdk-lib/aws-codebuild";
import * as codecommit from "aws-cdk-lib/aws-codecommit";
import * as codepipeline from "aws-cdk-lib/aws-codepipeline";
import * as codepipelineActions from "aws-cdk-lib/aws-codepipeline-actions";
import * as ecr from "aws-cdk-lib/aws-ecr";
import * as ecs from "aws-cdk-lib/aws-ecs";
import * as s3 from "aws-cdk-lib/aws-s3";
import type { Construct } from "constructs";

export interface PipelineStackProps extends cdk.StackProps {
  ecrRepo: ecr.IRepository;
  service: ecs.IBaseService;
  containerName: string;
}

export class PipelineStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: PipelineStackProps) {
    super(scope, id, props);

    const repoName = this.node.getContext("codecommitRepoName") as string;
    const repository = codecommit.Repository.fromRepositoryName(
      this,
      "SourceRepo",
      repoName
    );

    const buildProject = new codebuild.PipelineProject(this, "Build", {
      environment: {
        buildImage: codebuild.LinuxBuildImage.STANDARD_7_0,
        privileged: true, // docker build requires privileged mode
      },
      environmentVariables: {
        REPOSITORY_URI: { value: props.ecrRepo.repositoryUri },
        CONTAINER_NAME: { value: props.containerName },
      },
      // buildspec.yml lives in the app repo so build steps are versioned with code.
    });
    props.ecrRepo.grantPullPush(buildProject);

    const sourceOutput = new codepipeline.Artifact("Source");
    const buildOutput = new codepipeline.Artifact("Build");

    new codepipeline.Pipeline(this, "Pipeline", {
      pipelineName: "next-js-chat",
      pipelineType: codepipeline.PipelineType.V2,
      artifactBucket: new s3.Bucket(this, "Artifacts", {
        removalPolicy: cdk.RemovalPolicy.DESTROY,
        autoDeleteObjects: true,
        blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
        enforceSSL: true,
      }),
      stages: [
        {
          stageName: "Source",
          actions: [
            new codepipelineActions.CodeCommitSourceAction({
              actionName: "CodeCommit",
              repository,
              branch: "main",
              output: sourceOutput,
            }),
          ],
        },
        {
          stageName: "Build",
          actions: [
            new codepipelineActions.CodeBuildAction({
              actionName: "DockerBuildAndPush",
              project: buildProject,
              input: sourceOutput,
              outputs: [buildOutput],
            }),
          ],
        },
        {
          stageName: "Deploy",
          actions: [
            new codepipelineActions.EcsDeployAction({
              actionName: "EcsRollingDeploy",
              service: props.service,
              input: buildOutput, // contains imagedefinitions.json
            }),
          ],
        },
      ],
    });
  }
}
