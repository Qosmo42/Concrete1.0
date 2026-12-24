import pluginVue from 'eslint-plugin-vue';
import { withVueTs, vueTsConfigs } from '@vue/eslint-config-typescript';

export default withVueTs(
    {
        ignores: [
            'resources/js/actions/**',
            'resources/js/routes/**',
            'resources/js/wayfinder/**',
        ],
    },
    pluginVue.configs['flat/essential'],
    vueTsConfigs.base,
    { rules: { 'vue/multi-word-component-names': 'off' } },
);
