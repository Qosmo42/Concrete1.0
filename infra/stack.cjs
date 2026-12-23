const c = require("aws-cdk-lib");
const {
  aws_amplify: amplify,
  aws_s3: s3,
  aws_lambda: lambda,

  aws_dynamodb: ddb,
  aws_stepfunctions: sf,
  aws_stepfunctions_tasks: jobs,
  aws_apigatewayv2: http,
  aws_apigatewayv2_integrations: intg,
  aws_ecr_assets: ecr,
} = c;
const app = new c.App();
const stack = new c.Stack(app, "Baithak", {
  description: "Private organizer API and Amplify hosting for Baithak",
});
const host = new amplify.CfnApp(stack, "BaithakApp", {
  name: "baithak-seating",
  platform: "WEB",
});
const branch = new amplify.CfnBranch(stack, "Production", {
  appId: host.attrAppId,
  branchName: "main",
  enableAutoBuild: false,
  stage: "PRODUCTION",
});
const origin = "https://main." + host.attrDefaultDomain;
const data = new s3.Bucket(stack, "Data", {
  blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
  encryption: s3.BucketEncryption.S3_MANAGED,
  enforceSSL: true,
  lifecycleRules: [{ prefix: "jobs/", expiration: c.Duration.days(1) }],
  removalPolicy: c.RemovalPolicy.RETAIN,
});
const table = new ddb.Table(stack, "History", {
  partitionKey: { name: "pk", type: ddb.AttributeType.STRING },
  sortKey: { name: "v", type: ddb.AttributeType.NUMBER },
  billingMode: ddb.BillingMode.PAY_PER_REQUEST,
  removalPolicy: c.RemovalPolicy.RETAIN,
});
function worker(name, gateway = false) {
  const fn = new lambda.DockerImageFunction(stack, name + "Fn", {
    code: lambda.DockerImageCode.fromImageAsset(
      require("path").resolve(__dirname, "../backend"),
      {
        platform: ecr.Platform.LINUX_AMD64,
        cmd: ["backend.service." + (gateway ? "gateway" : "task")],
      },
    ),
    architecture: lambda.Architecture.X86_64,
    timeout: c.Duration.seconds(gateway ? 29 : 20),
    memorySize: gateway ? 1024 : 2048,
    environment: { BUCKET: data.bucketName, STEP: name },
  });
  if (gateway) data.grantReadWrite(fn);
  else data.grantReadWrite(fn, "jobs/*");
  return fn;
}
const tasks = ["Validate", "Layout", "Allocate", "Review"].map(
  (name) =>
    new jobs.LambdaInvoke(stack, name, {
      lambdaFunction: worker(name),
      payloadResponseOnly: true,
      retryOnServiceExceptions: false,
    }),
);
const flow = new sf.StateMachine(stack, "PlanWorkflow", {
  definitionBody: sf.DefinitionBody.fromChainable(
    tasks.reduce((a, b) => a.next(b)),
  ),
  stateMachineType: sf.StateMachineType.EXPRESS,
  timeout: c.Duration.seconds(26),
});
const gateway = worker("Gateway", true);
gateway.addEnvironment("TABLE", table.tableName);
gateway.addEnvironment("FLOW", flow.stateMachineArn);
const model = process.env.BEDROCK_MODEL_ID;
if (model) {
  if (!/^[a-z0-9.:-]+$/.test(model))
    throw Error("Use a direct foundation model ID");
  gateway.addEnvironment("BEDROCK_MODEL_ID", model);
  gateway.addToRolePolicy(
    new c.aws_iam.PolicyStatement({
      actions: ["bedrock:InvokeModel"],
      resources: [
        stack.formatArn({
          service: "bedrock",
          account: "",
          resource: "foundation-model",
          resourceName: model,
        }),
      ],
    }),
  );
}
table.grantReadWriteData(gateway);

flow.grantStartSyncExecution(gateway);
const api = new http.HttpApi(stack, "Api", {
  corsPreflight: {
    allowOrigins: [origin],
    allowMethods: [http.CorsHttpMethod.GET, http.CorsHttpMethod.POST],
    allowHeaders: ["content-type", "authorization"],
  },
});
const integration = new intg.HttpLambdaIntegration("Planner", gateway);
for (const route of [
  "versions",
  "events",
  "create",
  "inbox",
  "rsvp",
  "describe",
  "commit",
  "preview",
])
  api.addRoutes({
    path: "/" + route,
    methods: [http.HttpMethod.POST],
    integration,
  });
for (const [name, value] of Object.entries({
  Host: origin,
  ApiUrl: api.apiEndpoint,
  AppId: host.attrAppId,
}))
  new c.CfnOutput(stack, name, { value });
app.synth();
