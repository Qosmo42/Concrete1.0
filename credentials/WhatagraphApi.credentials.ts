import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class WhatagraphApi implements ICredentialType {
	name = 'whatagraphApi';

	displayName = 'Whatagraph API';

	icon: Icon = { light: 'file:../icons/whatagraph.svg', dark: 'file:../icons/whatagraph.dark.svg' };

	documentationUrl = 'https://api.whatagraph.com/pull-api';

	properties: INodeProperties[] = [
		{
			displayName: 'API Token',
			name: 'apiToken',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'A token from Settings > API tokens in Whatagraph. It starts with wg_pat_ and reads what you can see in your team.',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://api.whatagraph.com/api/v1',
			description: 'Leave as it is, unless Whatagraph gave you another address',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiToken}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl.replace(/\\/+$/, "")}}',
			url: '/me',
			method: 'GET',
		},
	};
}
