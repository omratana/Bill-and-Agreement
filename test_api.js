import http from 'http';

http.get('http://localhost:3000/api/invoices', (res) => {
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    const json = JSON.parse(data);
    console.log(json.invoices.slice(0, 5).map(inv => inv.date));
  });
});
