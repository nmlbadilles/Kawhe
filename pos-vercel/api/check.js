const { verifyToken, parseCookies } = require('./_lib/auth');

module.exports = async (req, res) => {
  const cookies = parseCookies(req.headers.cookie);
  const authenticated = verifyToken(cookies.pos_admin);
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ authenticated });
};
