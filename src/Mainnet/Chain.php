<?php

declare(strict_types=1);

namespace WebTecnologie\WtePayCommunity\Mainnet;

use DomainException;
use WebTecnologie\WtePayCommunity\Blockchain\{DisputedEvidence, JsonRpcTransport, RpcFailure, RpcProvider, RpcValues};

final readonly class Chain
{
    /** @param array{RpcProvider,RpcProvider} $providers */
    public function __construct(
        public array $deployment,
        private array $providers,
        private ?RpcProvider $historyFallback = null,
    ) {
        if ($deployment['chainId'] !== Profile::CHAIN_ID || count($providers) !== 2) {
            throw new \InvalidArgumentException('Invalid Mainnet profile.');
        }
        RpcValues::assertIndependent(...$providers);
        if ($providers[0] instanceof Provider && $providers[1] instanceof Provider
            && $providers[0]->operator() === $providers[1]->operator()) {
            throw new \InvalidArgumentException('Independent Mainnet RPCs required.');
        }
    }

    public static function configured(): self
    {
        $deployment = [
            'chainId' => Profile::CHAIN_ID,
            'tokenDeploymentBlock' => Profile::TOKEN_DEPLOYMENT_BLOCK,
            'token' => ['address' => strtolower(Profile::TOKEN), 'sha256' => Profile::TOKEN_RUNTIME_SHA256],
        ];
        return new self($deployment, [
            new Provider(new JsonRpcTransport('https://mainnet.base.org')),
            new Provider(new JsonRpcTransport('https://base-rpc.publicnode.com')),
        ], new Provider(new JsonRpcTransport('https://base.gateway.tenderly.co')));
    }

    /** Finalized WTE movements for one address, within one bounded window. */
    public function transfers(string $wallet, ?int $endBlock = null): array
    {
        $word = '0x'.self::addressWord($wallet);
        $block = $this->finalized();
        $deployment = $this->deployment['tokenDeploymentBlock'];
        $tip = $block['number'];
        if ($endBlock !== null && ($endBlock < $deployment || $endBlock > $tip)) {
            throw new \InvalidArgumentException('Invalid history block.');
        }
        $token = $this->deployment['token'];
        foreach ($this->providers as $provider) {
            RpcValues::assertContractCode($provider,$token['address'],$token['sha256'],self::at($block));
        }

        $end = $endBlock ?? $tip;
        // The pinned contract has zero initial supply and monotonically counts all mints.
        if ($this->totalMinted($block) === str_repeat('0',64)) {
            return ['chainId'=>Profile::CHAIN_ID,'fromBlock'=>$deployment,'toBlock'=>$end,'nextBlock'=>null,'transfers'=>[]];
        }

        $start = max($deployment,$end-1999);
        $filter = ['address'=>$token['address'],'fromBlock'=>'0x'.dechex($start),'toBlock'=>'0x'.dechex($end)];
        $topic = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
        $lookup = fn(RpcProvider $rpc): array => $this->transferLogs($rpc,$filter,$topic,$word,$start,$end);
        $results = [];
        foreach ($this->providers as $rpc) {
            try {
                $results[] = $lookup($rpc);
            } catch (RpcFailure) {
                // Transport failures may be corroborated by the independent history provider.
            }
        }
        if (count($results)===1 && $this->historyFallback!==null) {
            $results[] = $lookup($this->verifiedHistoryFallback($block,$token));
        }
        if (count($results)!==2) throw new RpcFailure('mainnet_transfer_logs_unavailable');
        if ($results[0]!==$results[1]) throw new DisputedEvidence('mainnet_transfer_log_disagreement');
        return ['chainId'=>Profile::CHAIN_ID,'fromBlock'=>$start,'toBlock'=>$end,
            'nextBlock'=>$start > $deployment ? $start-1 : null,'transfers'=>$results[0]];
    }

    private function verifiedHistoryFallback(array $block,array $token): RpcProvider
    {
        $fallback = $this->historyFallback ?? throw new RpcFailure('mainnet_history_fallback_unavailable');
        foreach ($this->providers as $rpc) {
            RpcValues::assertIndependent($rpc,$fallback);
            if ($rpc instanceof Provider && $fallback instanceof Provider && $rpc->operator()===$fallback->operator()) {
                throw new DisputedEvidence('mainnet_history_fallback_not_independent');
            }
        }
        if (RpcValues::quantity($fallback->read('eth_chainId',[]))!==Profile::CHAIN_ID
            || RpcValues::block($fallback,'finalized')['number']<$block['number']
            || RpcValues::block($fallback,$block['number'])['hash']!==$block['hash']) {
            throw new DisputedEvidence('mainnet_history_fallback_finality');
        }
        RpcValues::assertContractCode($fallback,$token['address'],$token['sha256'],self::at($block));
        return $fallback;
    }

    private function transferLogs(RpcProvider $rpc,array $filter,string $topic,string $wallet,int $start,int $end): array
    {
        $transfers = [];
        foreach ([[$topic,$wallet],[$topic,null,$wallet]] as $topics) {
            $entries = $rpc->read('eth_getLogs',[$filter+['topics'=>$topics]]);
            if (!is_array($entries) || !array_is_list($entries) || count($entries)>256) {
                throw new DisputedEvidence('invalid_mainnet_transfer_logs');
            }
            foreach ($entries as $entry) {
                $block = RpcValues::quantity(RpcValues::field($entry,'blockNumber'));
                $index = RpcValues::quantity(RpcValues::field($entry,'logIndex'));
                $arguments = RpcValues::field($entry,'topics');
                if ($block<$start || $block>$end || ($entry->removed??null)!==false
                    || RpcValues::hex(RpcValues::field($entry,'address'),20)!==$filter['address']
                    || !is_array($arguments) || !array_is_list($arguments) || count($arguments)!==3
                    || RpcValues::hex($arguments[0],32)!==$topic || RpcValues::hex($arguments[count($topics)-1],32)!==$wallet) {
                    throw new DisputedEvidence('unexpected_mainnet_transfer_log');
                }
                $amount = self::decimal(self::bytes32(RpcValues::field($entry,'data')));
                if ($amount==='0') continue;
                $log = ['block'=>$block,'index'=>$index,'blockHash'=>RpcValues::hex(RpcValues::field($entry,'blockHash'),32),
                    'hash'=>RpcValues::hex(RpcValues::field($entry,'transactionHash'),32),
                    'from'=>self::decodeAddress(self::bytes32($arguments[1])),'to'=>self::decodeAddress(self::bytes32($arguments[2])),
                    'amount'=>$amount];
                $key = $block.':'.$index;
                if (isset($transfers[$key]) && $transfers[$key]!==$log) {
                    throw new DisputedEvidence('conflicting_mainnet_transfer_log');
                }
                $transfers[$key] = $log;
            }
        }
        $ordered = array_values($transfers);
        usort($ordered,static fn(array $a,array $b):int=>[$b['block'],$b['index']]<=>[$a['block'],$a['index']]);
        return $ordered;
    }

    private function finalized(): array
    {
        foreach ($this->providers as $rpc) {
            if (RpcValues::quantity($rpc->read('eth_chainId',[]))!==Profile::CHAIN_ID) throw new DisputedEvidence('wrong_rpc_chain');
        }
        [$a,$b]=$this->providers;
        $height=min(RpcValues::block($a,'finalized')['number'],RpcValues::block($b,'finalized')['number']);
        $block=RpcValues::block($a,$height);
        if ($height<$this->deployment['tokenDeploymentBlock'] || RpcValues::block($b,$height)['hash']!==$block['hash']) {
            throw new DisputedEvidence('mainnet_finality_not_agreed');
        }
        return $block;
    }

    private function totalMinted(array $block): string
    {
        $args = [['to'=>$this->deployment['token']['address'],'data'=>'0xa2309ff8'],self::at($block)];
        [$a,$b] = $this->providers;
        $amount = RpcValues::hex($a->read('eth_call',$args),32);
        if ($amount !== RpcValues::hex($b->read('eth_call',$args),32)) {
            throw new DisputedEvidence('mainnet_call_disagreement');
        }
        return substr($amount,2);
    }

    private static function at(array $block): array
    {
        return ['blockHash'=>$block['hash'],'requireCanonical'=>true];
    }

    public static function bytes32(string $value): string
    {
        return substr(RpcValues::hex($value,32),2);
    }
    public static function addressWord(string $address): string
    {
        return str_repeat('0',24).substr(RpcValues::hex($address,20),2);
    }
    private static function decodeAddress(string $word): string
    {
        if (substr($word,0,24)!==str_repeat('0',24)) throw new DomainException('Invalid ABI address.');
        return '0x'.substr($word,24);
    }
    private static function decimal(string $word): string
    {
        $bytes = hex2bin($word);
        $decimal = '0';
        foreach (str_split($bytes) as $byte) {
            $carry = ord($byte);
            $result = '';
            for ($i = strlen($decimal) - 1; $i >= 0; $i--) {
                $carry += (int) $decimal[$i] * 256;
                $result = ($carry % 10).$result;
                $carry = intdiv($carry, 10);
            }
            $decimal = ltrim(($carry === 0 ? '' : (string) $carry).$result, '0') ?: '0';
        }
        return $decimal;
    }
}
