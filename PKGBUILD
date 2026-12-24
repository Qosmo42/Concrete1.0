# Maintainer: data219 <https://github.com/data219>
pkgname=keepass-plugin-http-alan-null
pkgver=2.3.1.0
pkgrel=1
pkgdesc='Maintained KeePassHTTP plugin for local credential access (alan-null fork)'
arch=('any')
url='https://github.com/alan-null/keepasshttp'
license=('GPL-3.0-only')
depends=('keepass')
provides=("keepass-plugin-http=${pkgver}" "keepasshttp=${pkgver}")
conflicts=('keepass-plugin-http' 'keepass-plugin-http-git' 'keepasshttp')
options=('!strip' '!debug')
source=("KeePassHttp-${pkgver}.plgx::${url}/releases/download/v${pkgver}/KeePassHttp.plgx")
sha256sums=('9da7a130f31bfb61e08f4df2beec65a6af55a4e30c8d94514e7665bf1af36136')

package() {
    install -Dm644 "KeePassHttp-${pkgver}.plgx" "${pkgdir}/usr/share/keepass/plugins/KeePassHttp.plgx"
}
