import OpenAI from "openai";
import { bedrock } from "openai/providers/bedrock/aws";
import { awsRegion } from "@/lib/config";

// OpenAI SDK pointed at Bedrock Mantle (OpenAI-compatible endpoint), signed with SigV4
// from the default AWS credential chain (AWS_PROFILE locally, task role on ECS).
// See aws/docs/bedrock-runtime/mantle-responses-api.md.
let client: OpenAI | undefined;

export function getMantleClient(): OpenAI {
  client ??= new OpenAI({
    provider: bedrock({ region: awsRegion, endpoint: "mantle", apiKey: null }),
  });
  return client;
}
