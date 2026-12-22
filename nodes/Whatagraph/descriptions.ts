import type { INodeProperties } from 'n8n-workflow';

const show = (resource: string, operation?: string[]) => ({
	show: operation ? { resource: [resource], operation } : { resource: [resource] },
});

const sourceIdField = (resource: string, operation: string[]): INodeProperties => ({
	displayName: 'Source Name or ID',
	name: 'sourceId',
	type: 'options',
	typeOptions: { loadOptionsMethod: 'getSources' },
	required: true,
	default: '',
	description:
		'The connected account to read, such as a Google Ads account. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
	displayOptions: show(resource, operation),
});

const reportTypeField = (resource: string, operation: string[]): INodeProperties => ({
	displayName: 'Report Type Name or ID',
	name: 'reportType',
	type: 'options',
	typeOptions: { loadOptionsMethod: 'getReportTypes', loadOptionsDependsOn: ['sourceId'] },
	default: '',
	description:
		'Ad sources such as Google Ads or TikTok Ads have report types, and a query or field list needs one of them. Sources without report types, such as GA4, show only None. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
	displayOptions: show(resource, operation),
});

const pagingFields = (resource: string, operation: string[]): INodeProperties[] => [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: show(resource, operation),
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { resource: [resource], operation, returnAll: [false] } },
	},
];

export const resourceField: INodeProperties = {
	displayName: 'Resource',
	name: 'resource',
	type: 'options',
	noDataExpression: true,
	options: [
		{ name: 'Data', value: 'data' },
		{ name: 'Field', value: 'field' },
		{ name: 'Source', value: 'source' },
	],
	default: 'data',
};

export const operationFields: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('data'),
		options: [
			{
				name: 'Query',
				value: 'query',
				description: 'Read metrics of a source for a date range, split by dimensions',
				action: 'Query data of a source',
			},
		],
		default: 'query',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('field'),
		options: [
			{
				name: 'Get Many Dimensions',
				value: 'getDimensions',
				description: 'List the dimensions a source can split its data by',
				action: 'Get many dimensions of a source',
			},
			{
				name: 'Get Many Metrics',
				value: 'getMetrics',
				description: 'List the metrics a source can report',
				action: 'Get many metrics of a source',
			},
			{
				name: 'Get Many Report Types',
				value: 'getReportTypes',
				description: 'List the report types of a source',
				action: 'Get many report types of a source',
			},
		],
		default: 'getMetrics',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('source'),
		options: [
			{
				name: 'Get',
				value: 'get',
				description: 'Get a source',
				action: 'Get a source',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'List the sources you can read',
				action: 'Get many sources',
			},
		],
		default: 'getAll',
	},
];

export const sourceFields: INodeProperties[] = [
	sourceIdField('source', ['get']),
	...pagingFields('source', ['getAll']),
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: show('source', ['getAll']),
		options: [
			{
				displayName: 'Channel Name or ID',
				name: 'channelId',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getChannels' },
				default: '',
				description:
					'Only sources of this channel, such as Google Ads. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Search',
				name: 'search',
				type: 'string',
				default: '',
				description: 'Only sources whose name contains this text',
			},
			{
				displayName: 'Status',
				name: 'status',
				type: 'options',
				options: [
					{ name: 'OK', value: 'ok' },
					{ name: 'Error', value: 'error', description: 'Sources someone has to reconnect in Whatagraph' },
				],
				default: 'ok',
			},
		],
	},
];

export const fieldFields: INodeProperties[] = [
	sourceIdField('field', ['getMetrics', 'getDimensions', 'getReportTypes']),
	reportTypeField('field', ['getMetrics', 'getDimensions']),
	{
		displayName: 'Search',
		name: 'search',
		type: 'string',
		default: '',
		description: 'Only fields whose name contains this text',
		displayOptions: show('field', ['getMetrics', 'getDimensions']),
	},
	...pagingFields('field', ['getMetrics', 'getDimensions']),
];

export const dataFields: INodeProperties[] = [
	sourceIdField('data', ['query']),
	reportTypeField('data', ['query']),
	{
		displayName: 'Metric Names or IDs',
		name: 'metrics',
		type: 'multiOptions',
		typeOptions: { loadOptionsMethod: 'getMetrics', loadOptionsDependsOn: ['sourceId', 'reportType'] },
		required: true,
		default: [],
		description:
			'The values to read. The rows are sorted by the first one, highest first. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		displayOptions: show('data', ['query']),
	},
	{
		displayName: 'Dimension Names or IDs',
		name: 'dimensions',
		type: 'multiOptions',
		typeOptions: { loadOptionsMethod: 'getDimensions', loadOptionsDependsOn: ['sourceId', 'reportType'] },
		default: [],
		description:
			'What to split the data by, such as Date or Campaign. One row for each combination. Leave empty for one row of totals. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		displayOptions: show('data', ['query']),
	},
	{
		displayName: 'Date Range',
		name: 'dateRange',
		type: 'options',
		options: [
			{ name: 'Custom', value: 'custom' },
			{ name: 'Last 30 Days', value: 'last30Days', description: 'The 30 days before today' },
			{ name: 'Last 7 Days', value: 'last7Days', description: 'The 7 days before today' },
			{ name: 'Last Month', value: 'lastMonth' },
			{ name: 'Last Year', value: 'lastYear' },
			{ name: 'This Month', value: 'thisMonth', description: 'From the 1st until today' },
			{ name: 'This Year', value: 'thisYear', description: 'From 1 January until today' },
			{ name: 'Today', value: 'today' },
			{ name: 'Yesterday', value: 'yesterday' },
		],
		default: 'last7Days',
		description: "Days are counted in the workflow's time zone",
		displayOptions: show('data', ['query']),
	},
	{
		displayName: 'From',
		name: 'from',
		type: 'dateTime',
		required: true,
		default: '',
		description: 'The first day of the range',
		displayOptions: { show: { resource: ['data'], operation: ['query'], dateRange: ['custom'] } },
	},
	{
		displayName: 'Till',
		name: 'till',
		type: 'dateTime',
		required: true,
		default: '',
		description: 'The last day of the range, included',
		displayOptions: { show: { resource: ['data'], operation: ['query'], dateRange: ['custom'] } },
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		placeholder: 'Add Condition',
		default: {},
		description: 'Conditions a row must meet. The totals cover only those rows.',
		displayOptions: show('data', ['query']),
		options: [
			{
				displayName: 'Condition',
				name: 'conditions',
				values: [
					{
						displayName: 'Dimension Name or ID',
						name: 'dimensionId',
						type: 'options',
						default: '',
						description: 'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
					},
					{
						displayName: 'Field Type',
						name: 'fieldType',
						type: 'options',
						options: [
							{
								name: 'Dimension',
								value: 'dimension',
							},
							{
								name: 'Metric',
								value: 'metric',
							},
						],
						default: 'dimension',
					},
					{
						displayName: 'Metric Name or ID',
						name: 'metricId',
						type: 'options',
						default: '',
						description: 'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
					},
					{
						displayName: 'Operator',
						name: 'operator',
						type: 'options',
						options: [
							{
								name: 'Contains',
								value: 'contains',
							},
							{
								name: 'Does Not Contain',
								value: 'not_contains',
							},
							{
								name: 'Does Not End With',
								value: 'not_ends_with',
							},
							{
								name: 'Does Not Equal',
								value: 'not_equals',
							},
							{
								name: 'Does Not Match Regex',
								value: 'not_matches_regex',
							},
							{
								name: 'Does Not Start With',
								value: 'not_starts_with',
							},
							{
								name: 'Ends With',
								value: 'ends_with',
							},
							{
								name: 'Equals',
								value: 'equals',
							},
							{
								name: 'Greater Than',
								value: 'greater_than',
								description: 'Metrics only',
							},
							{
								name: 'Greater Than or Equal',
								value: 'greater_than_or_equal',
								description: 'Metrics only',
							},
							{
								name: 'Is Empty',
								value: 'is_empty',
							},
							{
								name: 'Is Not Empty',
								value: 'is_not_empty',
							},
							{
								name: 'Is Not One Of',
								value: 'not_in',
							},
							{
								name: 'Is One Of',
								value: 'in',
							},
							{
								name: 'Less Than',
								value: 'less_than',
								description: 'Metrics only',
							},
							{
								name: 'Less Than or Equal',
								value: 'less_than_or_equal',
								description: 'Metrics only',
							},
							{
								name: 'Matches Regex',
								value: 'matches_regex',
							},
							{
								name: 'Starts With',
								value: 'starts_with',
							},
					],
						default: 'equals',
					},
					{
						displayName: 'OR Group',
						name: 'group',
						type: 'number',
						default: 0,
						description: 'Conditions with the same group number match when any of them does. 0 makes a condition its own group. Groups must all match.',
					},
					{
						displayName: 'Value',
						name: 'value',
						type: 'string',
						default: '',
						description: 'For Is One Of and Is Not One Of, separate values with commas. Not used by Is Empty and Is Not Empty.',
					},
			],
			},
		],
	},
	{
		displayName: 'Output',
		name: 'output',
		type: 'options',
		options: [
			{
				name: 'One Item per Row',
				value: 'rows',
				description: 'Each row becomes an item, with field names as keys',
			},
			{
				name: 'Query Summary',
				value: 'summary',
				description:
					'One item with the totals, the row count and download links to every row as CSV and NDJSON. Use it for large results.',
			},
		],
		default: 'rows',
		displayOptions: show('data', ['query']),
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: show('data', ['query']),
		options: [
			{
				displayName: 'Keys',
				name: 'keys',
				type: 'options',
				options: [
					{ name: 'Field Names', value: 'names', description: 'Such as Campaign and Clicks' },
					{ name: 'Field IDs', value: 'ids', description: 'Stable when a field is renamed' },
				],
				default: 'names',
				description: 'How the rows name their values',
			},
			{
				displayName: 'Max Rows',
				name: 'maxRows',
				type: 'number',
				typeOptions: { minValue: 1 },
				default: 10000,
				description: 'Stop after this many rows. Use Query Summary to get every row as a file.',
			},
			{
				displayName: 'Timeout (Minutes)',
				name: 'timeoutMinutes',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 60 },
				default: 10,
				description: 'How long to wait for a slow platform before failing',
			},
		],
	},
];
