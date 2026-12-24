import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
// Fail the build if the historical export fails validation against its fixture oracles.
execFileSync(process.execPath,[new URL('./verify-campaign.mjs',import.meta.url).pathname],{stdio:'inherit'});
const csv=read('evidence/campaign-228.csv');
const [header,...lines]=csv.trimEnd().split(/\r?\n/);const fields=header.split(',');
const rows=lines.map(line=>Object.fromEntries(line.split(',').map((v,i)=>[fields[i],/^(?:round|modelCalls|toolCalls|toolExecutions|retries|staleRefreshes|inputTokens|outputTokens|latencyMs|seenInSentry)$/.test(fields[i])?Number(v):v])));
const composed=JSON.parse(read('evidence/composed-cases.json'));
const timeoutLab=JSON.parse(execFileSync(process.execPath,[new URL('./verify-timeout-lab.mjs',import.meta.url).pathname,'--check'],{encoding:'utf8'}));
const sentryLab=JSON.parse(read('evidence/sentry-sdk-lab.json'));
const data=JSON.stringify({rows,csv,sha256:createHash('sha256').update(csv).digest('hex'),composed,timeoutLab,sentryLab}).replaceAll('<','\\u003c');
const template=read('scripts/explorer-template.html');
if(template.split('/*__EVIDENCE__*/').length!==2)throw Error('Missing or duplicate evidence marker');
mkdirSync(new URL('../docs/',import.meta.url),{recursive:true});
writeFileSync(new URL('../docs/index.html',import.meta.url),template.replace('/*__EVIDENCE__*/',data));
console.log('Built standalone evidence explorer: '+rows.length+' recorded audits, '+composed.cases+' separately labeled scripted cases.');
