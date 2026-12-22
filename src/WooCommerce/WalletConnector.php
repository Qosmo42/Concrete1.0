<?php

declare(strict_types=1);

namespace WebTecnologie\WtePayCommunity\WooCommerce;

final class WalletConnector
{
    private const OPTION = 'wte_community_reown_project_id';

    public static function registerSettings(): void
    {
        add_action('admin_menu',static function (): void {
            add_options_page('WebTecnologie PAY Community','WebTecnologie PAY Community','manage_options',
                'wtepay-community',self::showSettings(...));
        });
        add_action('admin_init',static function (): void {
            register_setting('wtepay-community',self::OPTION,[
                'type'=>'string','default'=>'','sanitize_callback'=>self::sanitizeProject(...),
            ]);
        });
    }

    public static function sanitizeProject(mixed $value): string
    {
        $value = is_string($value) ? trim($value) : '';
        if ($value === '' || preg_match('/\A[a-f0-9]{32}\z/Di',$value)) return $value;
        add_settings_error(self::OPTION,'wte_community_reown_invalid','Il Project ID Reown deve avere 32 caratteri esadecimali.');
        return (string)get_option(self::OPTION,'');
    }

    public static function showSettings(): void
    {
        if (!current_user_can('manage_options')) return;
        echo '<div class="wrap"><h1>WebTecnologie PAY Community</h1><p>Wallet e storico WTE in sola lettura su Base Mainnet.</p>';
        echo '<form method="post" action="options.php">';
        settings_fields('wtepay-community');
        settings_errors(self::OPTION);
        echo '<p><label for="wte-community-reown">Project ID Reown</label> <input type="text" class="regular-text"'
            .' id="wte-community-reown" name="'.esc_attr(self::OPTION).'" maxlength="32" value="'
            .esc_attr((string)get_option(self::OPTION,'')).'"></p>';
        echo '<p>'.(is_readable(self::adapterPath())
            ? 'Adattatore locale WalletConnect rilevato.'
            : 'Per usare WalletConnect installa l’adattatore locale come descritto nella guida.').'</p>';
        submit_button();
        echo '</form></div>';
    }

    private static function adapterPath(): string
    {
        return WP_CONTENT_DIR.'/wte-community-reown/connector.js';
    }

    public static function enqueue(): void
    {
        $handle = 'wte-community-wallet-connector';
        if (wp_script_is($handle,'enqueued')) return;
        wp_enqueue_script($handle,plugins_url('assets/wallet-connector.js',WTE_PAY_COMMUNITY_FILE),[],WTE_PAY_COMMUNITY_VERSION,true);
        $path = self::adapterPath();
        $config = [
            'projectId'=>(string)get_option(self::OPTION,''),
            'sdkUrl'=>is_readable($path) ? add_query_arg('ver',(string)filemtime($path),content_url('wte-community-reown/connector.js')) : '',
        ];
        wp_add_inline_script($handle,'window.WtePayCommunityWalletConfig = '.
            wp_json_encode($config,JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT).';','before');
    }
}
