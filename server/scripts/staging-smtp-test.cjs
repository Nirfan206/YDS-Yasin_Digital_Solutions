// Local TLS handshake and login only. No provider access or message delivery.
const { execFileSync } = require("node:child_process");
const { smtp, mailbox, company } = require("../dist/mail");
const tls = require("node:tls");
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
const pem = execFileSync(
  process.argv[2] || "openssl",
  [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-days",
    "1",
    "-subj",
    "/CN=localhost",
    "-addext",
    "subjectAltName=DNS:localhost,IP:127.0.0.1",
    "-keyout",
    "-",
    "-out",
    "-",
  ],
  { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
);
const cert = pem.slice(pem.indexOf("-----BEGIN CERTIFICATE"));
const key = pem.slice(0, pem.indexOf("-----BEGIN CERTIFICATE"));
tls.setDefaultCACertificates([cert]);
const password = randomUUID();
let authenticated = false;
const server = tls.createServer({ cert, key }, (socket) => {
  socket.write("220 localhost ESMTP\r\n");
  let buffer = "";
  socket.on("data", (b) => {
    buffer += b;
    while (buffer.includes("\r\n")) {
      const line = buffer.slice(0, buffer.indexOf("\r\n"));
      buffer = buffer.slice(line.length + 2);
      if (line.startsWith("EHLO "))
        socket.write("250-localhost\r\n250 AUTH PLAIN\r\n");
      else if (line.startsWith("AUTH PLAIN ")) {
        authenticated =
          Buffer.from(line.slice(11), "base64").toString() ===
          "\0" + mailbox + "\0" + password;
        socket.write(authenticated ? "235 OK\r\n" : "535 Denied\r\n");
      } else if (line === "QUIT") socket.end("221 Goodbye\r\n");
      else socket.end("550 No submission allowed\r\n");
    }
  });
});
server.listen(0, "127.0.0.1", async () => {
  try {
    const transport = smtp({
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String(server.address().port),
      SMTP_SECURE: "true",
      SMTP_USER: mailbox,
      SMTP_PASS: password,
      MAIL_FROM_NAME: company,
      MAIL_FROM_EMAIL: mailbox,
      MAIL_REPLY_TO: mailbox,
    });

    await transport.verify();
    assert(authenticated);
    console.log(
      "Local SMTP TLS and authentication passed. No message submitted.",
    );
  } catch (e) {
    console.error(e.code, e.command, e.cause?.code);
    process.exitCode = 1;
    console.error("Local SMTP verification failed");
  } finally {
    server.close();
  }
});
