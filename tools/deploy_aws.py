"""Apply v3 compute with caller's federated AWS identity. Never prints parameters."""
import os
import subprocess
params={
 'ImageUri':os.environ['IMAGE_URI'], 'GroupId':os.environ['GROUP_ID'],
 'PhotoBucket':os.environ['PHOTO_BUCKET'], 'PhotoTable':os.environ['PHOTO_TABLE'],
 'RuntimeRoleArn':os.environ['RUNTIME_ROLE_ARN'],
 'BedrockModelId':os.environ['BEDROCK_MODEL_ID'], 'LabAccessToken':os.environ['LAB_ACCESS_TOKEN']}
result=subprocess.run(['aws','cloudformation','deploy','--stack-name',os.environ['STACK_NAME'],
 '--template-file','infra/aws-v3.yaml','--no-fail-on-empty-changeset',
 '--parameter-overrides']+[f'{k}={v}' for k,v in params.items()],check=False)
if result.returncode:
    raise SystemExit('CloudFormation deployment failed; inspect stack events. Parameters are not printed.')
