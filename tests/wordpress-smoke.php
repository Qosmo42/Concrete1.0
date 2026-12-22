<?php

if (!defined('WP_CLI') || !WP_CLI || !defined('WTE_PAY_COMMUNITY_VERSION')) {
    throw new RuntimeException('Run this check through WP-CLI in an isolated site with the Community plugin activated.');
}

$namespace = '/webtecnologie-pay-community/v1';
$history = $namespace . '/account/mainnet-history';
$routes = array_keys(rest_get_server()->get_routes());
$communityRoutes = array_values(array_filter($routes, static fn (string $route): bool => str_starts_with($route, $namespace)));

$gateways = array_filter(
    array_keys(WC()->payment_gateways()->payment_gateways()),
    static fn (string $key): bool => (bool) preg_match('/^(wtepay|wte-community|webtecnologie-pay)/i', $key)
);

$request = new WP_REST_Request('POST', $history);
$response = rest_do_request($request);
$menu = wc_get_account_menu_items();

if ($communityRoutes !== [$namespace, $history] || $gateways !== [] || $response->get_status() !== 401
    || !shortcode_exists('webtecnologie_pay_community_wallet') || !isset($menu['webtecnologie-pay-community'])
    || get_option('wte_community_reown_project_id', '') !== '') {
    WP_CLI::error('Unexpected route, gateway, permission, endpoint or bundled wallet configuration.');
}

WP_CLI::success('Community account and shortcode active, protected REST route and no financial gateways.');
