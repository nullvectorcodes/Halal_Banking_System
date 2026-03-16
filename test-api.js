fetch('http://localhost:3000/api/yahoo?symbol=AAPL')
  .then(res => res.json())
  .then(data => console.log('Data length:', data.length, data.slice(0, 2)))
  .catch(err => console.error(err));
