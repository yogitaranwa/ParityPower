// Parity — the country pages.
//
// One job: fill the switcher from the bundled list and take the reader to the
// country they pick. The list is a single small file rather than 199 options
// repeated in every page.
const select = document.querySelector('[data-country-switch]');

if (select) {
  fetch('../data/countries.json', { headers: { accept: 'application/json' } })
    .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
    .then((list) => {
      const current = select.getAttribute('data-current') || '';
      const options = list.map(([iso, name, level]) => {
        const option = document.createElement('option');
        option.value = `${iso.toLowerCase()}.html`;
        option.textContent = `${name} - ${level}`;
        if (name === current) option.selected = true;
        return option;
      });
      select.append(...options);
      select.addEventListener('change', () => {
        if (select.value) window.location.href = select.value;
      });
    })
    .catch(() => {
      select.setAttribute('disabled', 'disabled');
      const fallback = document.createElement('a');
      fallback.href = 'index.html';
      fallback.className = 'country-switch-fallback';
      fallback.textContent = 'Browse every country';
      select.after(fallback);
    });
}
