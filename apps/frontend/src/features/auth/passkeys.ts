function decodeBase64URL(value: string) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(base64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function encodeBase64URL(value: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(value))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function creationOptions(options: { challenge: string; user: { id: string }; excludeCredentials?: { id: string }[] }) {
  return {
    ...options,
    challenge: decodeBase64URL(options.challenge),
    user: { ...options.user, id: decodeBase64URL(options.user.id) },
    excludeCredentials: options.excludeCredentials?.map((credential) => ({ ...credential, id: decodeBase64URL(credential.id) })),
  } as unknown as PublicKeyCredentialCreationOptions;
}

export function assertionOptions(options: { challenge: string; allowCredentials?: { id: string }[] }) {
  return {
    ...options,
    challenge: decodeBase64URL(options.challenge),
    allowCredentials: options.allowCredentials?.map((credential) => ({ ...credential, id: decodeBase64URL(credential.id) })),
  } as unknown as PublicKeyCredentialRequestOptions;
}

export function credentialJSON(credential: PublicKeyCredential) {
  const response = credential.response;
  const result: Record<string, unknown> = {
    id: credential.id,
    rawId: encodeBase64URL(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment,
    clientExtensionResults: credential.getClientExtensionResults(),
  };
  if ("attestationObject" in response) {
    const attestation = response as AuthenticatorAttestationResponse;
    result.response = {
      clientDataJSON: encodeBase64URL(attestation.clientDataJSON),
      attestationObject: encodeBase64URL(attestation.attestationObject),
      transports: attestation.getTransports(),
    };
  } else {
    const assertion = response as AuthenticatorAssertionResponse;
    result.response = {
      clientDataJSON: encodeBase64URL(assertion.clientDataJSON),
      authenticatorData: encodeBase64URL(assertion.authenticatorData),
      signature: encodeBase64URL(assertion.signature),
      userHandle: assertion.userHandle ? encodeBase64URL(assertion.userHandle) : null,
    };
  }
  return result;
}
