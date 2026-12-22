import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, sleep } from 'n8n-workflow';

export const DEFAULT_BASE_URL = 'https://api.whatagraph.com/api/v1';

type Context = IExecuteFunctions | ILoadOptionsFunctions;

interface ApiResponse {
	statusCode: number;
	headers: IDataObject;
	body: IDataObject;
}

interface RequestOptions {
	qs?: IDataObject;
	body?: IDataObject;
	headers?: IDataObject;
	itemIndex?: number;
}

// A busy API answers 429 with Retry-After; a request waits that long and tries again a few times.
const MAX_RATE_LIMIT_RETRIES = 4;
const MAX_RETRY_AFTER_SECONDS = 30;

export function retryAfterSeconds(headers: IDataObject, fallback = 1): number {
	const value = Number(headers['retry-after']);

	return Number.isFinite(value) && value > 0 ? Math.min(value, MAX_RETRY_AFTER_SECONDS) : fallback;
}

/**
 * Sends one request to the Pull API and answers its status, headers and body. Errors come back as
 * problem+json; they are thrown as NodeApiError with the API's own message and code.
 */
export async function apiRequest(
	this: Context,
	method: IHttpRequestMethods,
	path: string,
	{ qs, body, headers, itemIndex }: RequestOptions = {},
): Promise<ApiResponse> {
	const credentials = await this.getCredentials('whatagraphApi');
	const baseUrl = String(credentials.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
	const options: IHttpRequestOptions = {
		method,
		url: `${baseUrl}${path}`,
		qs,
		body,
		json: true,
		headers: { Accept: 'application/json', ...headers },
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	};

	for (let attempt = 0; ; attempt++) {
		const response = (await this.helpers.httpRequestWithAuthentication.call(
			this,
			'whatagraphApi',
			options,
		)) as ApiResponse;

		if (response.statusCode === 429 && attempt < MAX_RATE_LIMIT_RETRIES) {
			await sleep(retryAfterSeconds(response.headers ?? {}) * 1000);
			continue;
		}

		if (response.statusCode >= 400) {
			throw apiError.call(this, response, itemIndex);
		}

		return { ...response, body: (response.body ?? {}) as IDataObject };
	}
}

export function apiError(this: Context, response: ApiResponse, itemIndex?: number): NodeApiError {
	const problem = (response.body ?? {}) as IDataObject;
	const detail = typeof problem.detail === 'string' ? problem.detail : `The Whatagraph API answered ${response.statusCode}`;
	const fieldErrors = problem.errors && typeof problem.errors === 'object' ? (problem.errors as IDataObject) : undefined;
	const fields = fieldErrors
		? Object.entries(fieldErrors)
				.map(([field, messages]) => `${field}: ${([] as unknown[]).concat(messages).join(' ')}`)
				.join('\n')
		: '';

	return new NodeApiError(this.getNode(), problem as JsonObject, {
		message: detail,
		description: [fields, problem.code ? `Code: ${String(problem.code)}` : '', problem.request_id ? `Request id: ${String(problem.request_id)}` : '']
			.filter(Boolean)
			.join('\n'),
		httpCode: String(response.statusCode),
		itemIndex,
	});
}

/**
 * Reads the pages of a list until it ends or `max` items are read.
 */
export async function apiList(
	this: Context,
	path: string,
	qs: IDataObject = {},
	max = Infinity,
	pageSize = 200,
	itemIndex?: number,
): Promise<IDataObject[]> {
	const items: IDataObject[] = [];
	let cursor: string | undefined;

	do {
		const limit = Math.min(pageSize, max - items.length);
		const { body } = await apiRequest.call(this, 'GET', path, {
			qs: { ...qs, limit, ...(cursor ? { cursor } : {}) },
			itemIndex,
		});
		items.push(...((body.data as IDataObject[]) ?? []));
		const page = (body.page ?? {}) as IDataObject;
		cursor = page.has_more && page.next_cursor ? String(page.next_cursor) : undefined;
	} while (cursor && items.length < max);

	return items.slice(0, max);
}
