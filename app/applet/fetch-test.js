import fetch from 'node-fetch';

(async () => {
    const res = await fetch('http://localhost:3000/api/sheets/script-fetch');
    if (res.ok) {
        const data = await res.json();
        console.log(JSON.stringify(data.invoices[0], null, 2));
    } else {
        console.error('Failed to fetch', await res.text());
    }
})();
