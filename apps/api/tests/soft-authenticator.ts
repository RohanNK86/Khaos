/**
 * A software WebAuthn authenticator for tests and the smoke script: a real P-256 key that registers ("none" attestation)
 * and signs assertions exactly like Touch ID / Windows Hello would, user present + user verified.
 */
import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from "node:crypto";
import type {
  AuthenticationResponseJSON, PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { isoBase64URL, isoCBOR } from "@simplewebauthn/server/helpers";

const FLAG_UP = 0x01;
const FLAG_UV = 0x04;
const FLAG_AT = 0x40;

const sha256 = (b: Uint8Array) => new Uint8Array(createHash("sha256").update(b).digest());
const concat = (...parts: Uint8Array[]) => Uint8Array.from(Buffer.concat(parts.map((p) => Buffer.from(p))));
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return new Uint8Array(b); };
const u16 = (n: number) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return new Uint8Array(b); };
const json = (o: unknown) => new TextEncoder().encode(JSON.stringify(o));

export class SoftAuthenticator {
  readonly credentialId = new Uint8Array(randomBytes(16));
  private privateKey: KeyObject;
  private cosePublicKey: Uint8Array;
  private counter = 0;

  constructor(readonly origin = "http://localhost:3000", readonly rpId = "localhost") {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    this.privateKey = privateKey;
    const jwk = publicKey.export({ format: "jwk" });
    const coord = (v?: string) => new Uint8Array(Buffer.from(v!, "base64url"));
    // COSE_Key: kty EC2 (1:2), alg ES256 (3:-7), crv P-256 (-1:1), x (-2), y (-3)
    const cose = new Map<number, unknown>([[1, 2], [3, -7], [-1, 1], [-2, coord(jwk.x)], [-3, coord(jwk.y)]]);
    this.cosePublicKey = isoCBOR.encode(cose as never);
  }

  get id(): string {
    return isoBase64URL.fromBuffer(this.credentialId);
  }

  register(options: PublicKeyCredentialCreationOptionsJSON): RegistrationResponseJSON {
    const clientDataJSON = json({ type: "webauthn.create", challenge: options.challenge, origin: this.origin, crossOrigin: false });
    const authData = concat(
      sha256(new TextEncoder().encode(this.rpId)), Uint8Array.of(FLAG_UP | FLAG_UV | FLAG_AT), u32(this.counter),
      new Uint8Array(16), u16(this.credentialId.length), this.credentialId, this.cosePublicKey,
    );
    const att = new Map<string, unknown>([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]);
    const attestationObject = isoCBOR.encode(att as never); // CBOR map {fmt, attStmt, authData} ("none" attestation)
    return {
      id: this.id, rawId: this.id, type: "public-key", clientExtensionResults: {},
      response: { clientDataJSON: isoBase64URL.fromBuffer(clientDataJSON), attestationObject: isoBase64URL.fromBuffer(attestationObject), transports: ["internal"] },
    };
  }

  /** Sign the request's challenge (for a seal: the run's preview digest). */
  authenticate(options: Pick<PublicKeyCredentialRequestOptionsJSON, "challenge">): AuthenticationResponseJSON {
    this.counter++;
    const clientDataJSON = json({ type: "webauthn.get", challenge: options.challenge, origin: this.origin, crossOrigin: false });
    const authenticatorData = concat(sha256(new TextEncoder().encode(this.rpId)), Uint8Array.of(FLAG_UP | FLAG_UV), u32(this.counter));
    const signature = sign("sha256", concat(authenticatorData, sha256(clientDataJSON)), this.privateKey);
    return {
      id: this.id, rawId: this.id, type: "public-key", clientExtensionResults: {},
      response: {
        clientDataJSON: isoBase64URL.fromBuffer(clientDataJSON),
        authenticatorData: isoBase64URL.fromBuffer(authenticatorData),
        signature: isoBase64URL.fromBuffer(new Uint8Array(signature)),
      },
    };
  }
}
