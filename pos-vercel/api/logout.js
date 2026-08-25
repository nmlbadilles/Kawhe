module.exports = async (req, res) => {
  res.setHeader(
    'Set-Cookie',
    `pos_admin=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax; Secure`
  );
  res.status(200).json({ ok: true });
};
