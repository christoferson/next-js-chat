import * as cdk from "aws-cdk-lib";
import { AppStack } from "../lib/app-stack.js";
import { PipelineStack } from "../lib/pipeline-stack.js";

const app = new cdk.App();

// Concrete env required: PrefixList.fromLookup is a context lookup.
const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION ?? "us-east-1",
};

const appStack = new AppStack(app, "NextJsChatApp", { env });

new PipelineStack(app, "NextJsChatPipeline", {
  env,
  ecrRepo: appStack.ecrRepo,
  service: appStack.service,
  containerName: appStack.containerName,
});
