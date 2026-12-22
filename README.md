# n8n-nodes-whatagraph

Read marketing data from [Whatagraph](https://whatagraph.com) in your n8n workflows: Google Ads, Meta Ads, GA4, LinkedIn Ads, Search Console and every other source connected to your Whatagraph team.

The node uses the [Whatagraph Pull API](https://api.whatagraph.com/pull-api). It only reads data.

## Install

In n8n, open **Settings > Community nodes**, choose **Install**, and enter `n8n-nodes-whatagraph`.

## Credentials

1. In Whatagraph, open **Settings > API tokens** and create a token with **Read only** access.
2. In n8n, add a **Whatagraph API** credential and paste the token. Leave the base URL as it is.

A token reads what you can see in your Whatagraph team. Revoke it in Whatagraph at any time.

## Operations

| Resource | Operation | What it does |
| --- | --- | --- |
| Data | Query | Reads metrics of a source for a date range, split by dimensions. One item per row, or one summary item with totals and download links. |
| Field | Get Many Metrics / Dimensions / Report Types | Lists the fields of a source and their ids. |
| Source | Get / Get Many | Lists the sources you can read. |

### Query

- **Source**, **Metrics** and **Dimensions** load from your account. In an expression, use ids from the Field operations.
- **Report Type**: ad sources such as Google Ads and TikTok Ads have report types (campaign, ad group, keyword and more), and a query needs one. Sources without report types, such as GA4, show only None.
- **Date Range** has presets (yesterday, last 7 days, last month and more) counted in the workflow's time zone, or a custom range.
- **Filters** keep rows that meet conditions. Conditions with the same OR group match when any of them does.
- Rows come back keyed by field name (or by id, in **Options > Keys**).
- Most queries answer in one call. A slow platform can take longer; the node waits up to the timeout in **Options**.
- **Query Summary** returns the totals and links to CSV and NDJSON files of every row, for results too large for items.

Metrics such as reach or averages do not add up across rows or days. Use the totals of the query, not a sum of the rows. The API reference explains `period_total` for each metric.

## Example workflows

Import one in n8n with **Workflow menu > Import from File**, then pick your source and fields in each Whatagraph node.

| Workflow | What it does |
| --- | --- |
| [Tour of the node](examples/01-tour-of-the-whatagraph-node.json) | Lists sources and fields, and queries a source by rows and as totals. |
| [Ask your marketing data](examples/02-ask-your-marketing-data-ai-agent.json) | An AI agent that answers questions in chat, with Whatagraph as its tools. |
| [Daily ad numbers to Google Sheets](examples/03-daily-ad-numbers-to-google-sheets.json) | Adds yesterday's numbers by campaign to a sheet every morning. |
| [Weekly digest to Slack](examples/04-weekly-digest-to-slack.json) | Posts last week's totals against the week before every Monday. |
| [Campaign spend alert](examples/05-spend-alert.json) | Warns in Slack when a campaign spent more than a limit yesterday. |
| [AI-written weekly summary](examples/06-ai-weekly-summary-email.json) | Has a model summarize last week's numbers and emails it. |

## Compatibility

Tested with n8n 3.6.8, installed as a community node.

## Resources

- [Pull API reference](https://api.whatagraph.com/pull-api)
- [n8n community nodes](https://docs.n8n.io/integrations/community-nodes/)
