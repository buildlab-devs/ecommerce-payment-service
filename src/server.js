require('dotenv').config();
const app = require('./app');

const PORT = process.env.PORT || 4006;

app.listen(PORT, () => {
  console.log(`payment-service running on http://localhost:${PORT}`);
});
