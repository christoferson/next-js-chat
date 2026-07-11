# CodePipeline — CodeCommit source → CodeBuild → ECS deploy

- Source: https://docs.aws.amazon.com/cdk/api/v2/docs/aws-cdk-lib.aws_codepipeline_actions-readme.html
  (fetched 2026-07-11; aws-cdk-lib@2.261.0)

## Actions used

- `CodeCommitSourceAction({ actionName, repository, branch, output })` — repository may
  be `codecommit.Repository.fromRepositoryName(...)` for the pre-existing repo.
- `CodeBuildAction({ actionName, project, input, outputs })`
  - Project needs `environment: { privileged: true }` for docker build.
  - `grantPullPush(project)` on the ECR repo.
- `EcsDeployAction({ actionName, service, input })`
  - Input artifact must contain **imagedefinitions.json**:
    `[{"name": "<containerName>", "imageUri": "<uri:tag>"}]`
  - `name` must equal the container name in the task definition.
  - Default deploymentTimeout 60 min.

## buildspec notes

- `aws ecr get-login-password | docker login --username AWS --password-stdin <uri>` is
  the current login flow (the old `$(aws ecr get-login)` shown in some CDK README
  examples is deprecated CLI v1).
- `CODEBUILD_RESOLVED_SOURCE_VERSION` = commit SHA; short-hash tag keeps images traceable.
- LinuxBuildImage.STANDARD_7_0 ships docker + node.
