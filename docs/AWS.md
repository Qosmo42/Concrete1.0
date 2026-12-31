# AWS deployment guide

Snapthyr starts in local mode. No live AWS account, DNS zone, MySQL endpoint or cloud credentials were used to validate this release. The code includes a boto3 storage backend, a storage provisioner, a Lambda handler and a Step Functions workflow. Live deployment is a separate operation that incurs charges and requires account-specific resources.

## Review before deployment

Use an isolated lab account and an empty data directory. Do not mix an existing local catalogue with AWS storage. Use a different bucket pair and KMS alias for each installation. The provisioner manages fixed IAM role names, alarms, a trail, bucket policies and retention settings. Do not point it at infrastructure used by other projects.

Keep the CLI environment active. The following commands preview configuration and do not contact AWS.

```sh
python -m snapthyr provision --dry-run --export policies-preview
python -m snapthyr deploy-dr
```

Create a separate folder named aws-lab outside the source tree and copy deploy/aws.example.json to aws-lab/config.json. Replace bucket names and all infrastructure placeholders before deployment. The example contains no live credentials. Use short-lived AWS profiles or instance roles. Keep the operator's provisioning credentials separate from the application's identities.

### Storage and agent

1. Choose globally unique bucket names with room for the -audit-logs suffix. Enable the Mumbai and Hyderabad regions in the account. Review the generated policy examples. Consider billing, quotas and cleanup before creating anything.
2. The apply command below uses the operator's default boto3 session. It creates or updates a multi-region KMS key, S3 versioning, retention, blocked public access, cross-region replication, IAM roles, logging, notifications and monitoring. It writes the resolved KMS ARN and SNS topic into the selected configuration. IAM and KMS propagation can take time. Inspect resources after a partial run before retrying.
3. Configure separate backup and restore SDK profiles. The provisioned workload roles trust EC2. To use profiles on a workstation, grant equivalent scoped access through your organisation's existing federation or role trust. The backup role generates envelope keys. The restore role must access both buckets and decrypt with the Hyderabad key replica. The admin role requires MFA. Verify that the SNS topic policy allows the intended CloudWatch alarms. Confirm email subscriptions.
4. Register a disposable source, run the first backup and inspect replication before conducting a replica-only drill. The console shows local catalogue history. Check S3 Storage Lens, replication metrics and CloudWatch directly for AWS class usage and replication lag.
5. To mirror catalogue history, set database_url using a SQLAlchemy MySQL URL for a dedicated schema. Prefer a restricted configuration file and TLS with certificate checks. Do not include secrets in a submission. The mirror runs after successful backups. The sync command refreshes it on demand. The agent excludes the dashboard user table from this mirror.

Only after review, the following commands apply storage changes and run the agent.

```sh
python -m snapthyr --home ../aws-lab provision --apply
python -m snapthyr --home ../aws-lab serve
```

Object Lock in governance mode defaults to 30 days. Archive uploads request 2,555 days in compliance mode. **Compliance retention can prevent removal even by the account owner.** Avoid the archive tier in short-lived cloud trials. Understand [S3 Object Lock](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html) and [replication with KMS](https://docs.aws.amazon.com/AmazonS3/latest/userguide/replication-config-for-kms-objects.html) before applying.

### Database and volume snapshots

The agent's critical policy runs every 30 minutes. The optional AWS Backup plan uses hourly snapshots in accordance with [AWS Backup scheduling options](https://docs.aws.amazon.com/aws-backup/latest/devguide/plan-options-and-configuration.html). Set dr.backup_resources to the selected RDS and EBS resource ARNs and dr.backup_role_arn to the service role. Verify vault and source key permissions for cross-region copy. If this list is empty the provisioner skips that plan.

For a stricter database recovery objective, pre-provision a compatible cross-region read replica and set use_read_replica to true. The DR instance identifier must match the replica. Snapshot mode requires a fresh encrypted MySQL snapshot in Hyderabad matching rds_identifier. Inspect its actual creation time. Hourly snapshots plus copy time alone may miss the one-hour recovery point target.

### Web application and automatic recovery

Build a DR-region AMI for your application with a name starting with ami_name_prefix. Configure the application to read the restored database endpoint from the SSM parameter named in db_parameter. Grant the instance role access only to the required parameter and secret. Confirm that the load balancer can reach the health endpoint over your private network.

The DR workflow expects the following existing resources.

| Configuration | Operator supplies |
|---|---|
| health_url, dr_endpoint, record_name, hosted_zone_id | Three distinct names for a primary-only HTTPS health endpoint, a DR load balancer with HTTPS, and a non-apex service CNAME. Provide the Route 53 zone ID. |
| launch_template, target_group_arn | A Hyderabad EC2 launch template and instance target group. Restrict traffic to the application port and allow the instance role to read the configured SSM parameter. |
| db_subnet_group, db_security_groups, dr_db_identifier, db_parameter | Private RDS networking, a dedicated recovery database identifier and an SSM parameter path |
| lambda_role_arn | A Lambda execution role with logging, alarm read access in us-east-1, needed EC2, target registration, RDS, KMS, scoped PassRole, SSM, SNS and Route 53 change permissions for these resources |
| states_role_arn | A Step Functions execution role allowed to invoke the snapthyr-pilot function |
| events_role_arn, forward_role_arn | Roles allowing EventBridge to start the state machine and forward alarm events to the Hyderabad event bus, respectively |
| dr_topic_arn | A subscribed recovery alert topic in Hyderabad |

The function needs HTTPS access to the DR hostname. Its /health response must return HTTP 200 and a JSON database field equal to ok. The workflow restores or promotes the database first, sets the database endpoint, launches the application, tests both paths and then updates the CNAME. It checks the endpoint again before cutover. Application-specific writer fencing and data synchronisation are operator responsibilities.

Route 53 checks the primary endpoint every 30 seconds with a three-failure threshold. Its [CloudWatch health metrics](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/monitoring-health-checks.html) are in us-east-1. Only the alarm event is forwarded to Hyderabad for orchestration. Backup objects are configured for the two Indian regions. Allow for alarm and DNS propagation time in exercises.

The first command below creates or updates the workflow with the event rules disabled. The second enables real failover. Inspect the generated definitions, permission boundaries, test DNS record and current database recovery point first. Run this against a dedicated test zone before considering any production environment.

```sh
python -m snapthyr --home ../aws-lab deploy-dr --apply
python -m snapthyr --home ../aws-lab deploy-dr --apply --activate
```

The default scheduler runs with the console. For a headless Linux instance, set dr.agent_instance_id and dr.agent_command to an SSM-managed EC2 instance and a fixed command such as /opt/snapthyr/.venv/bin/python -m snapthyr --home /var/lib/snapthyr. Install the package or configure the module path first. When activated, the additional EventBridge rules dispatch tick every minute and verify weekly through Lambda and Systems Manager. Restrict SendCommand to the nominated instance and AWS-RunShellScript. Do not run the console scheduler against the same catalogue at the same time. Review Systems Manager command output and failures.

See [runbooks](RUNBOOKS.md) for failback. This deployment has no automatic teardown. Disable event rules, inspect active executions, restore DNS and inventory instances, databases, snapshots, load balancers, alarms, trails, IAM, KMS and storage charges after each lab. Retain required keys until every dependent recovery point is retired.
