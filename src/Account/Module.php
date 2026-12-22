<?php

declare(strict_types=1);

namespace WebTecnologie\WtePayCommunity\Account;

use WebTecnologie\WtePayCommunity\Blockchain\RpcValues;
use WebTecnologie\WtePayCommunity\Mainnet\{Chain,Portal};

final class Module
{
    public const ENDPOINT = 'webtecnologie-pay-community';
    public const REST_NAMESPACE = 'webtecnologie-pay-community/v1';

    public static function register(): void
    {
        add_action('init',self::endpoint(...));
        add_shortcode('webtecnologie_pay_community_wallet',[Portal::class,'wallet']);
        add_filter('woocommerce_account_menu_items',static function (array $items): array {
            $logout = $items['customer-logout'] ?? null;
            unset($items['customer-logout']);
            $items[self::ENDPOINT] = 'WebTecnologie PAY Community';
            if ($logout !== null) $items['customer-logout'] = $logout;
            return $items;
        });
        add_action('woocommerce_account_'.self::ENDPOINT.'_endpoint',self::render(...));
        add_action('rest_api_init',self::routes(...));
        add_filter('rest_post_dispatch',static function ($response, $server, \WP_REST_Request $request) {
            if ($request->get_route() === '/'.self::REST_NAMESPACE.'/account/mainnet-history') {
                $response->header('Cache-Control','private, no-store, max-age=0');
            }
            return $response;
        },10,3);
    }

    public static function endpoint(): void
    {
        add_rewrite_endpoint(self::ENDPOINT,EP_ROOT | EP_PAGES);
    }

    public static function url(string $section): string
    {
        return add_query_arg('wte_section',$section,wc_get_account_endpoint_url(self::ENDPOINT));
    }

    public static function render(): void
    {
        if (!is_user_logged_in()) return;
        nocache_headers();
        $section = is_string($_GET['wte_section'] ?? null) ? sanitize_key(wp_unslash($_GET['wte_section'])) : 'dashboard';
        Portal::account($section);
    }

    public static function routes(): void
    {
        register_rest_route(self::REST_NAMESPACE,'/account/mainnet-history',[
            'methods'=>'POST',
            'permission_callback'=>static function (\WP_REST_Request $request): bool|\WP_Error {
                if (!is_user_logged_in() || wp_get_session_token() === '') {
                    return new \WP_Error('wtepay_login','Accedi al tuo account.',['status'=>401]);
                }
                return wp_verify_nonce($request->get_header('X-WP-Nonce'),'wp_rest') !== false
                    ?: new \WP_Error('wtepay_nonce','Ricarica la pagina e riprova.',['status'=>403]);
            },
            'callback'=>self::history(...),
        ]);
    }

    public static function history(\WP_REST_Request $request): \WP_REST_Response|\WP_Error
    {
        $body = $request->get_json_params();
        $end = $body['endBlock'] ?? null;
        if (strlen($request->get_body()) > 256 || !is_array($body) || array_diff_key($body,['wallet'=>true,'endBlock'=>true]) !== []
            || !is_string($body['wallet'] ?? null) || ($end !== null && !is_int($end))) {
            return new \WP_Error('wtepay_history_invalid','Richiesta non valida.',['status'=>400]);
        }

        try {
            $wallet = RpcValues::hex($body['wallet'],20);
        } catch (\DomainException) {
            return new \WP_Error('wtepay_history_invalid','Indirizzo wallet non valido.',['status'=>400]);
        }
        $key = 'wtecomm_hist_'.get_current_user_id().'_'.intdiv(time(),60);
        $requests = (int)get_transient($key);
        if ($requests >= 6) return new \WP_Error('wtepay_rate','Riprova tra un minuto.',['status'=>429]);
        set_transient($key,$requests+1,60);
        try {
            return new \WP_REST_Response(Chain::configured()->transfers($wallet,$end),200);
        } catch (\InvalidArgumentException) {
            return new \WP_Error('wtepay_history_invalid','Intervallo non valido.',['status'=>400]);
        } catch (\Throwable) {
            return new \WP_Error('wtepay_history_unavailable','Storico Mainnet temporaneamente indisponibile.',['status'=>503]);
        }
    }
}
