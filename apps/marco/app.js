const input = document.querySelector('#amount');
const result = document.querySelector('#result');
const from = document.querySelector('#from');
const to = document.querySelector('#to');
let selling = false;
function update() {
  const amount = Number(input.value);
  result.textContent = Number.isFinite(amount) && amount >= 0 ? new Intl.NumberFormat('en-US', {maximumFractionDigits: 9}).format(selling ? amount / 10000 : amount * 10000) : '—';
  from.textContent = selling ? 'MARCO' : 'SOL';
  to.textContent = selling ? 'SOL' : 'MARCO';
}
input.addEventListener('input', update);
document.querySelector('#reverse').addEventListener('click', () => { selling = !selling; update(); });
update();
