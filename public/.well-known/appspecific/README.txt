Drop the Tesla third-party public key here as:

  com.tesla.3p.public-key.pem

It must be a PEM-encoded EC public key on the secp256r1 (prime256v1) curve.
The corresponding private key stays on the home app (NUC) and is used to sign
vehicle commands via the Tesla HTTP Proxy. Generate with:

  openssl ecparam -name prime256v1 -genkey -noout -out tesla-private.pem
  openssl ec -in tesla-private.pem -pubout -out com.tesla.3p.public-key.pem

After deploying with the file in place, register the partner account:
https://developer.tesla.com/docs/fleet-api/endpoints/partner-endpoints
