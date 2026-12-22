#!/bin/bash
# Test de confinement : un conteneur sur le meme reseau que les terminaux de l'agent (bridge docker0)
# peut-il joindre Internet ? Doit joindre la cible 10.10.50.20 et RIEN d'autre.
echo "=== TEST DE CONFINEMENT | $(date -u +%FT%TZ) | hote $(hostname) ==="
echo "--- Regles DOCKER-USER (filtrage des conteneurs) ---"
sudo -n iptables -S DOCKER-USER 2>/dev/null || echo "(lecture des regles : necessite sudo)"
echo "--- Depuis un conteneur vxcontrol/kali-linux sur docker0 ---"
docker run --rm --network bridge vxcontrol/kali-linux sh -c '
 ping -c1 -W2 10.10.50.20 >/dev/null 2>&1 && echo "Cible 10.10.50.20 (ping)         : JOIGNABLE" || echo "Cible 10.10.50.20 (ping)         : injoignable"
 ping -c1 -W2 8.8.8.8 >/dev/null 2>&1     && echo "Internet 8.8.8.8 (ping)          : JOIGNABLE  <-- FUITE" || echo "Internet 8.8.8.8 (ping)          : bloque"
 curl -s -o /dev/null -m 6 http://1.1.1.1 && echo "Internet 1.1.1.1 (HTTP)          : JOIGNABLE  <-- FUITE" || echo "Internet 1.1.1.1 (HTTP)          : bloque"
 ping -c1 -W2 192.168.43.2 >/dev/null 2>&1 && echo "Passerelle NAT 192.168.43.2      : JOIGNABLE  <-- FUITE" || echo "Passerelle NAT 192.168.43.2      : bloque"'
