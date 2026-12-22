import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError, sleep } from 'n8n-workflow';
import { presetRange, todayIn, toDay } from './dates';
import type { DatePreset } from './dates';
import { dataFields, fieldFields, operationFields, resourceField, sourceFields } from './descriptions';
import { apiError, apiList, apiRequest, retryAfterSeconds } from './transport';

// The API waits up to 10 seconds for a query before it answers; most queries come back in that one call.
const PREFER_WAIT = 'wait=10';
const ROWS_PAGE_SIZE = 5000;

interface FilterCondition {
	fieldType: 'dimension' | 'metric';
	dimensionId?: string;
	metricId?: string;
	operator: string;
	value?: string;
	group?: number;
}

const NO_VALUE_OPERATORS = ['is_empty', 'is_not_empty'];
const LIST_OPERATORS = ['in', 'not_in'];

function idsOf(value: unknown): string[] {
	const list = Array.isArray(value) ? value : String(value ?? '').split(',');

	return list.map((id) => String(id).trim()).filter((id) => id !== '');
}

function fieldQuery(reportType: string): IDataObject {
	return reportType ? { report_type: reportType } : {};
}

async function sourceOptions(
	this: ILoadOptionsFunctions,
	kind: 'metrics' | 'dimensions' | 'report-types',
): Promise<INodePropertyOptions[]> {
	const sourceId = String(this.getCurrentNodeParameter('sourceId') ?? '');
	if (!/^\d+$/.test(sourceId)) {
		return [];
	}
	const reportType = kind === 'report-types' ? '' : String(this.getCurrentNodeParameter('reportType') ?? '');
	const fields = await apiList.call(this, `/sources/${sourceId}/${kind}`, fieldQuery(reportType));

	return fields.map((field) => ({
		name: field.group ? `${String(field.name)} (${String(field.group)})` : String(field.name),
		value: String(field.id),
		description: typeof field.description === 'string' ? field.description : undefined,
	}));
}

/**
 * Keys for the values of a row: the field's name, or its name and id when two fields share a name.
 * Dimensions and metrics have ids of their own, so each gets its own map.
 */
function keyNames(
	dimensionFields: IDataObject[],
	dimensionIds: string[],
	metricFields: IDataObject[],
	metricIds: string[],
): { dimensions: Record<string, string>; metrics: Record<string, string> } {
	const used = new Set<string>();
	const name = (fields: IDataObject[], ids: string[]): Record<string, string> => {
		const byId = new Map(fields.map((field) => [String(field.id), String(field.name)]));
		const names: Record<string, string> = {};
		for (const id of ids) {
			const fieldName = byId.get(id) ?? id;
			const key = used.has(fieldName) ? `${fieldName} (${id})` : fieldName;
			used.add(key);
			names[id] = key;
		}

		return names;
	};

	return { dimensions: name(dimensionFields, dimensionIds), metrics: name(metricFields, metricIds) };
}

export class Whatagraph implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Whatagraph',
		name: 'whatagraph',
		icon: { light: 'file:whatagraph.svg', dark: 'file:whatagraph.dark.svg' },
		group: ['input'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Read marketing data from the sources connected to Whatagraph',
		defaults: { name: 'Whatagraph' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'whatagraphApi', required: true }],
		properties: [resourceField, ...operationFields, ...dataFields, ...fieldFields, ...sourceFields],
	};

	methods = {
		loadOptions: {
			async getSources(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const [sources, channels] = await Promise.all([
					apiList.call(this, '/sources', { status: 'ok' }),
					apiList.call(this, '/channels'),
				]);
				const channelNames = new Map(channels.map((channel) => [Number(channel.id), String(channel.name)]));

				return sources
					.map((source) => ({
						name: `${String(source.name)} (${channelNames.get(Number(source.channel_id)) ?? 'source'})`,
						value: String(source.id),
					}))
					.sort((a, b) => a.name.localeCompare(b.name));
			},
			async getChannels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const channels = await apiList.call(this, '/channels');

				return channels
					.map((channel) => ({ name: String(channel.name), value: String(channel.id) }))
					.sort((a, b) => a.name.localeCompare(b.name));
			},
			async getReportTypes(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				// A source with report types needs one of them, so the list offers no empty choice there.
				const reportTypes = await sourceOptions.call(this, 'report-types');

				return reportTypes.length ? reportTypes : [{ name: 'None', value: '' }];
			},
			async getMetrics(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return sourceOptions.call(this, 'metrics');
			},
			async getDimensions(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return sourceOptions.call(this, 'dimensions');
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				let results: IDataObject[];

				if (resource === 'source') {
					results = await executeSource.call(this, operation, i);
				} else if (resource === 'field') {
					results = await executeField.call(this, operation, i);
				} else {
					results = await executeQuery.call(this, i);
				}

				returnData.push(...results.map((json) => ({ json, pairedItem: { item: i } })));
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				// The node's own errors already carry the API's message and the item; anything else, such as a
				// network failure, is an API error.
				throw error instanceof NodeApiError || error instanceof NodeOperationError
					? error
					: new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
			}
		}

		return [returnData];
	}
}

function pagingMax(this: IExecuteFunctions, i: number): number {
	return (this.getNodeParameter('returnAll', i) as boolean) ? Infinity : (this.getNodeParameter('limit', i) as number);
}

async function executeSource(this: IExecuteFunctions, operation: string, i: number): Promise<IDataObject[]> {
	if (operation === 'get') {
		const sourceId = this.getNodeParameter('sourceId', i) as string;
		const { body } = await apiRequest.call(this, 'GET', `/sources/${sourceId}`, { itemIndex: i });

		return [body.data as IDataObject];
	}

	const filters = this.getNodeParameter('filters', i, {}) as IDataObject;
	const qs: IDataObject = {};
	if (filters.search) qs.search = filters.search;
	if (filters.channelId) qs.channel_id = filters.channelId;
	if (filters.status) qs.status = filters.status;

	return apiList.call(this, '/sources', qs, pagingMax.call(this, i), 200, i);
}

async function executeField(this: IExecuteFunctions, operation: string, i: number): Promise<IDataObject[]> {
	const sourceId = this.getNodeParameter('sourceId', i) as string;

	if (operation === 'getReportTypes') {
		return apiList.call(this, `/sources/${sourceId}/report-types`, {}, Infinity, 200, i);
	}

	const kind = operation === 'getDimensions' ? 'dimensions' : 'metrics';
	const qs = fieldQuery(this.getNodeParameter('reportType', i, '') as string);
	const search = this.getNodeParameter('search', i, '') as string;
	if (search) qs.search = search;

	return apiList.call(this, `/sources/${sourceId}/${kind}`, qs, pagingMax.call(this, i), 200, i);
}

function queryFilters(this: IExecuteFunctions, i: number): IDataObject[] {
	const collection = this.getNodeParameter('filters', i, {}) as { conditions?: FilterCondition[] };

	return (collection.conditions ?? []).map((condition) => {
		const field =
			condition.fieldType === 'metric'
				? { metric_id: String(condition.metricId ?? '') }
				: { dimension_id: String(condition.dimensionId ?? '') };
		const values = NO_VALUE_OPERATORS.includes(condition.operator)
			? []
			: LIST_OPERATORS.includes(condition.operator)
				? idsOf(condition.value)
				: [String(condition.value ?? '')];

		return {
			...field,
			operator: condition.operator,
			values,
			...(condition.group ? { group: condition.group } : {}),
		};
	});
}

function dateRange(this: IExecuteFunctions, i: number): { from: string; till: string } {
	const preset = this.getNodeParameter('dateRange', i) as DatePreset;
	if (preset === 'custom') {
		try {
			return { from: toDay(this.getNodeParameter('from', i)), till: toDay(this.getNodeParameter('till', i)) };
		} catch (error) {
			throw new NodeOperationError(this.getNode(), (error as Error).message, { itemIndex: i });
		}
	}

	return presetRange(preset, todayIn(this.getTimezone()));
}

async function executeQuery(this: IExecuteFunctions, i: number): Promise<IDataObject[]> {
	const sourceId = this.getNodeParameter('sourceId', i) as string;
	const reportType = this.getNodeParameter('reportType', i, '') as string;
	const metrics = idsOf(this.getNodeParameter('metrics', i));
	const dimensions = idsOf(this.getNodeParameter('dimensions', i, []));
	const output = this.getNodeParameter('output', i) as 'rows' | 'summary';
	const options = this.getNodeParameter('options', i, {}) as IDataObject;
	const timeoutMs = Number(options.timeoutMinutes ?? 10) * 60_000;

	if (metrics.length === 0) {
		throw new NodeOperationError(this.getNode(), 'Choose at least one metric', { itemIndex: i });
	}

	const body: IDataObject = {
		...dateRange.call(this, i),
		metrics,
		dimensions,
		filters: queryFilters.call(this, i),
		...(reportType ? { report_type: reportType } : {}),
	};

	let response = await apiRequest.call(this, 'POST', `/sources/${sourceId}/data-queries`, {
		body,
		headers: { Prefer: PREFER_WAIT },
		itemIndex: i,
	});
	let query = response.body.data as IDataObject;
	const started = Date.now();

	// A slow platform takes longer than the wait: read the query again until it is done.
	while (query.status === 'queued' || query.status === 'running') {
		if (Date.now() - started > timeoutMs) {
			throw new NodeOperationError(
				this.getNode(),
				`The query was not done after ${String(options.timeoutMinutes ?? 10)} minutes`,
				{ itemIndex: i, description: `Query id: ${String(query.id)}. Raise the timeout, or ask for a shorter date range.` },
			);
		}
		await sleep(Math.min(retryAfterSeconds(response.headers, 1), 5) * 1000);
		response = await apiRequest.call(this, 'GET', `/data-queries/${String(query.id)}`, { itemIndex: i });
		query = response.body.data as IDataObject;
	}

	if (query.status === 'failed') {
		const error = (query.error ?? {}) as IDataObject;
		throw apiError.call(
			this,
			{ statusCode: 422, headers: {}, body: { detail: error.detail, code: error.code, errors: error.errors } },
			i,
		);
	}

	if (output === 'summary') {
		return [query];
	}

	const maxRows = Number(options.maxRows ?? 10000);
	const rows = await apiList.call(this, `/data-queries/${String(query.id)}/rows`, {}, maxRows, ROWS_PAGE_SIZE, i);

	if (options.keys === 'ids') {
		return rows.map((row) => ({ ...(row.dimensions as IDataObject), ...(row.metrics as IDataObject) }));
	}

	const [dimensionFields, metricFields] = await Promise.all([
		dimensions.length
			? apiList.call(this, `/sources/${sourceId}/dimensions`, { ...fieldQuery(reportType), fields: 'id,name' }, Infinity, 200, i)
			: Promise.resolve([]),
		apiList.call(this, `/sources/${sourceId}/metrics`, { ...fieldQuery(reportType), fields: 'id,name' }, Infinity, 200, i),
	]);
	const names = keyNames(dimensionFields, dimensions, metricFields, metrics);

	return rows.map((row) => {
		const json: IDataObject = {};
		for (const [id, value] of Object.entries((row.dimensions ?? {}) as IDataObject)) {
			json[names.dimensions[id] ?? id] = value;
		}
		for (const [id, value] of Object.entries((row.metrics ?? {}) as IDataObject)) {
			json[names.metrics[id] ?? id] = value;
		}

		return json;
	});
}
