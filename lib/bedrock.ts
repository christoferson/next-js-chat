import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { awsRegion } from "./config";

// One shared client per server process; credentials come from the default provider
// chain (task role on ECS, profile/env locally). Never exposed to the browser.
let client: BedrockRuntimeClient | undefined;

export function getBedrockClient(): BedrockRuntimeClient {
  if (!client) {
    client = new BedrockRuntimeClient({ region: awsRegion });
  }
  return client;
}
