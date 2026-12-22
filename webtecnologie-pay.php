<?php
/**
 * Plugin Name: WebTecnologie PAY Community Edition
 * Description: Read-only Web3 and WTE portal for WooCommerce on Base Mainnet.
 * Version: 0.6.7-community
 * Requires at least: 6.5
 * Requires PHP: 8.2
 * Requires Plugins: woocommerce
 * Author: WebTecnologie
 * License: GPL-2.0-or-later
 * License URI: https://www.gnu.org/licenses/old-licenses/gpl-2.0.html
 * Text Domain: webtecnologie-pay-community
 */

declare(strict_types=1);

if (!defined('ABSPATH')) {
    return;
}

define('WTE_PAY_COMMUNITY_FILE', __FILE__);
define('WTE_PAY_COMMUNITY_VERSION', '0.6.7-community');

spl_autoload_register(static function (string $class): void {
    $prefix = 'WebTecnologie\\WtePayCommunity\\';
    if (!str_starts_with($class,$prefix)) return;
    $name = substr($class,strlen($prefix));
    if (strpbrk($name,'./') !== false) return;
    $path = __DIR__.'/src/'.str_replace('\\','/',$name).'.php';
    if (is_file($path)) require $path;
});

use WebTecnologie\WtePayCommunity\Account\Module;
use WebTecnologie\WtePayCommunity\WooCommerce\WalletConnector;

register_activation_hook(__FILE__, static function (): void {
    Module::endpoint();
    flush_rewrite_rules(false);
});

add_action('plugins_loaded', static function (): void {
    if (!class_exists(\WooCommerce::class,false)) return;
    Module::register();
    WalletConnector::registerSettings();
});

add_action('before_woocommerce_init', static function (): void {
    if (class_exists(\Automattic\WooCommerce\Utilities\FeaturesUtil::class)) {
        \Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility('custom_order_tables',__FILE__,true);
        \Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility('cart_checkout_blocks',__FILE__,true);
    }
});
