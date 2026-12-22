<?php

declare(strict_types=1);

use WebTecnologie\WtePayCommunity\Blockchain\{DisputedEvidence, JsonRpcTransport, RpcProvider};
use WebTecnologie\WtePayCommunity\Mainnet\{Chain, Profile};

spl_autoload_register(static function (string $class): void {
    $prefix = 'WebTecnologie\\WtePayCommunity\\';
    if (str_starts_with($class,$prefix)) require dirname(__DIR__).'/src/'.str_replace('\\','/',substr($class,strlen($prefix))).'.php';
});
$count = 0;
$check = static function (bool $valid, string $label) use (&$count): void {
    if (!$valid) throw new RuntimeException($label);
    ++$count;
    echo 'OK ', $label, PHP_EOL;
};
class FixtureRpc implements RpcProvider
{
    public const BLOCK = '0x'.'1111111111111111111111111111111111111111111111111111111111111111';
    public const TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
    public function __construct(private string $id,private int $chain=8453,private bool $minted=false,private bool $divergent=false) {}
    public function identity(): string { return $this->id; }
    public function read(string $method,array $params): mixed
    {
        $hash = self::BLOCK;
        return match($method) {
            'eth_chainId' => '0x'.dechex($this->chain),
            'eth_getBlockByNumber' => (object)['number'=>'0x'.dechex(1500),'hash'=>$hash,'timestamp'=>'0x1'],
            'eth_getCode' => '0x6000',
            'eth_call' => '0x'.str_repeat('0',63).($this->minted?'1':'0'),
            'eth_getLogs' => [ (object)[
                'blockNumber'=>'0x'.dechex(1500), 'logIndex'=>'0x0','removed'=>false,
                'address'=>strtolower(Profile::TOKEN),'blockHash'=>$hash,
                'topics'=>[self::TOPIC,'0x'.str_repeat('0',24).str_repeat('1',40),'0x'.str_repeat('0',24).str_repeat('1',40)],
                'data'=>'0x'.str_repeat('0',63).($this->divergent?'2':'1'),
                'transactionHash'=>'0x'.str_repeat('b',64),
            ] ],
            default => throw new RuntimeException('RPC inatteso'),
        };
    }
}
$config=['chainId'=>8453,'tokenDeploymentBlock'=>10,'token'=>[
    'address'=>strtolower(Profile::TOKEN),'sha256'=>hash('sha256',hex2bin('6000')),
]];
$wallet='0x'.str_repeat('1',40);
$chain=new Chain($config,[new FixtureRpc('base'),new FixtureRpc('public')]);
$result=$chain->transfers($wallet);
$check($result['chainId']===8453 && $result['transfers']===[] && $result['toBlock']===1500,'Storico finalizzato senza movimenti');
$chain=new Chain($config,[new FixtureRpc('base',minted:true),new FixtureRpc('public',minted:true)]);
$result=$chain->transfers($wallet);
$check(count($result['transfers'])===1 && $result['transfers'][0]['amount']==='1','Transfer verificato su due provider e deduplicato');
try {
    (new Chain($config,[new FixtureRpc('base',minted:true),new FixtureRpc('public',minted:true,divergent:true)]))->transfers($wallet);
    throw new RuntimeException('Discordanza RPC erroneamente accettata');
} catch (DisputedEvidence) { $check(true,'Discordanza RPC rifiutata'); }
try {
    (new Chain($config,[new FixtureRpc('base'),new FixtureRpc('public',84532)]))->transfers($wallet);
    throw new RuntimeException('Rete errata accettata');
} catch (DisputedEvidence) { $check(true,'Rete RPC diversa bloccata'); }
$transport=new JsonRpcTransport('https://mainnet.base.org',static fn () => throw new RuntimeException('Nessuna richiesta deve partire'));
foreach (['eth_sendTransaction','eth_sendRawTransaction','personal_sign','wallet_sendCalls'] as $method) {
    try {
        $transport->read($method,[]);
        throw new RuntimeException($method.' erroneamente accettato');
    } catch (InvalidArgumentException) { $check(true,'Trasporto rifiuta '.$method); }
}
if (in_array('--live',$argv,true)) {
    $result=Chain::configured()->transfers($wallet);
    $check($result['chainId']===8453 && $result['toBlock']>=Profile::TOKEN_DEPLOYMENT_BLOCK,'Base Mainnet reale, blocco finalizzato '.$result['toBlock']);
}
echo $count," verifiche PHP della sola lettura\n";
