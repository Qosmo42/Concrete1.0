<?php

declare(strict_types=1);

namespace WebTecnologie\WtePayCommunity\Mainnet;

use WebTecnologie\WtePayCommunity\Account\Module as Account;
use WebTecnologie\WtePayCommunity\WooCommerce\WalletConnector;

final class Portal
{
    private const NAME = 'WebTecnologie PAY Community';
    private const NAV = ['dashboard'=>'Panoramica','wallets'=>'Wallet','transactions'=>'Storico'];

    public static function account(string $section): void
    {
        if (!isset(self::NAV[$section])) $section = 'dashboard';
        echo '<section class="webtecnologie-pay-community wte-mainnet-portal" data-wte-community-account>';
        echo self::heading();
        echo '<nav class="wte-account-nav" aria-label="WebTecnologie PAY Community">';
        foreach (self::NAV as $key=>$label) {
            echo '<a href="'.esc_url(Account::url($key)).'"'.($key===$section?' aria-current="page"':'').'>'.esc_html($label).'</a>';
        }
        echo '</nav>';
        if ($section === 'transactions') {
            echo '<p>Gli ordini del negozio sono disponibili in <a href="'
                .esc_url(wc_get_account_endpoint_url('orders')).'">I miei ordini</a>.</p>';
        } elseif ($section === 'dashboard') {
            echo '<p>Consulta il wallet WTE e i movimenti finalizzati su Base Mainnet.</p>';
        }
        $session = wp_get_session_token();
        $scope = $session === '' ? '' : hash_hmac('sha256','wte-community-wallet-preference',$session);
        echo self::renderWallet(false,$section === 'transactions',$scope).'</section>';
    }

    public static function wallet(): string
    {
        return self::renderWallet(true);
    }

    private static function heading(): string
    {
        return '<header class="wte-mainnet-heading"><h2>'.esc_html(self::NAME)
            .'</h2><span class="wte-ui-tag">Base Mainnet · 8453</span></header>';
    }

    private static function renderWallet(bool $standalone,bool $history=false,string $scope=''): string
    {
        WalletConnector::enqueue();
        wp_enqueue_style('wte-community-mainnet-portal',plugins_url('assets/mainnet-wallet.css',WTE_PAY_COMMUNITY_FILE),[],WTE_PAY_COMMUNITY_VERSION);
        wp_enqueue_script('wte-community-mainnet-wallet',plugins_url('assets/mainnet-wallet.js',WTE_PAY_COMMUNITY_FILE),
            ['wte-community-wallet-connector'],WTE_PAY_COMMUNITY_VERSION,true);
        $header = $standalone ? self::heading() : '<h3>'.($history?'Movimenti WTE':'Wallet WTE').'</h3>';
        $historyPanel = $history ? '<section class="wte-mainnet-history" data-wte-history-panel data-endpoint="'
            .esc_url(rest_url(Account::REST_NAMESPACE.'/account/mainnet-history')).'" data-nonce="'.esc_attr(wp_create_nonce('wp_rest')).'">'
            .'<p data-wte-history-status role="status">Collega il wallet per vedere i movimenti WTE finalizzati.</p>'
            .'<ul data-wte-history-items hidden></ul>'
            .'<button type="button" class="wtepay-button wtepay-button-secondary" data-wte-history-more hidden>Blocchi precedenti</button>'
            .'<button type="button" class="wtepay-button wtepay-button-secondary" data-wte-history-retry hidden>Riprova</button></section>' : '';
        $token = Profile::TOKEN;
        return '<section class="webtecnologie-pay-community wte-mainnet-portal" data-wte-community-wallet data-token="'.esc_attr($token)
            .'" data-wte-wallet-scope="'.esc_attr($scope).'">'
            .$header.'<p>Consulta il saldo WTE del wallet su Base Mainnet.</p>'
            .'<div class="wte-mainnet-actions"><button type="button" class="wtepay-button" data-wte-connect>Collega wallet</button>'
            .'<button type="button" class="wtepay-button wtepay-button-secondary" data-wte-switch hidden>Passa a Base Mainnet</button>'
            .'<button type="button" class="wtepay-button wtepay-button-secondary" data-wte-disconnect hidden>Disconnetti</button></div>'
            .'<p role="status" aria-live="polite" data-wte-status>Wallet scollegato</p>'
            .'<dl><dt>Saldo</dt><dd data-wte-balance>— WTE</dd><dt>Rete attiva</dt><dd data-wte-network>—</dd>'
            .'<dt>Wallet</dt><dd><code data-wte-address>—</code></dd><dt>Contratto WTE</dt><dd><a href="'
            .esc_url(Profile::EXPLORER.'/token/'.$token).'" target="_blank" rel="noopener noreferrer"><code>'
            .esc_html($token).'</code></a></dd></dl>'
            .'<p><a data-wte-history hidden target="_blank" rel="noopener noreferrer">Storico completo su BaseScan</a></p>'.$historyPanel.'</section>';
    }
}
