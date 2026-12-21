"""Fetch the deployed SPL Token binary for local validator tests."""
import base64
import json
from pathlib import Path
from urllib.request import Request, urlopen

RPC = 'https://api.mainnet-beta.solana.com'
ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
def get_account(address):
    payload = {'jsonrpc': '2.0', 'id': 1, 'method': 'getAccountInfo', 'params': [address, {'encoding': 'base64'}]}
    with urlopen(Request(RPC, data=json.dumps(payload).encode(), headers={'Content-Type': 'application/json'}), timeout=30) as response:
        return json.load(response)['result']['value']
def base58(data):
    number = int.from_bytes(data, 'big')
    result = ''
    while number:
        number, digit = divmod(number, 58)
        result = ALPHABET[digit] + result
    return '1' * (len(data) - len(data.lstrip(b'\0'))) + result
program = get_account('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
loader = 'BPFLoaderUpgradeab1e11111111111111111111111'
if not program or not program['executable'] or program['owner'] != loader:
    raise RuntimeError('Unexpected program account')
data = base64.b64decode(program['data'][0], validate=True)
if data[:4] != b'\x02\0\0\0' or len(data) != 36:
    raise RuntimeError('Unexpected upgradeable program state')
account = get_account(base58(data[4:]))
if not account or account['owner'] != loader:
    raise RuntimeError('Unexpected program data account')
data = base64.b64decode(account['data'][0], validate=True)
if data[:4] != b'\x03\0\0\0' or data[45:49] != b'\x7fELF':
    raise RuntimeError('Unexpected program data state')
Path('tests/fixtures/spl_token.so').write_bytes(data[45:])
