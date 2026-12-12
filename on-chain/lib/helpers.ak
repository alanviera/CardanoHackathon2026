use cardano/address
use cardano/assets.{add, from_lovelace, zero}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction,
}
use contracts_library/settings/types.{SettingsDatum}
use protocol_settings.{ProtocolSettings}

pub const test_token_name = "hello world"

pub const test_policy_id =
  #"00000000000000000000000000000000000000000000000000000000"

pub const test_settings_policy =
  #"11111111111111111111111111111111111111111111111111111111"

pub const test_settings_token_name = "settings"

// Distinct 28-byte verification-key hashes for the garantia roles, so tests can
// build a `Datum` with real, non-colliding credentials (the on-chain code never
// compares against these — they just have to be well-formed and distinct).
pub const test_depositor =
  #"a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0"

pub const test_beneficiary =
  #"b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0"

pub const test_oracle_1 =
  #"c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1"

pub const test_oracle_2 =
  #"c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2"

pub const test_oracle_3 =
  #"c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3"

pub const test_arbiter =
  #"d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0"

/// An unrelated operator/admin key hash, for "withdrawal to an operator" tests.
pub const test_operator =
  #"e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0"

/// A policy id distinct from `test_policy_id`, for a second, unrelated agreement
/// in a double-satisfaction test.
pub const test_other_policy_id =
  #"22222222222222222222222222222222222222222222222222222222"

pub fn mock_output_reference(index: Int) -> OutputReference {
  OutputReference {
    transaction_id: #"0000000000000000000000000000000000000000000000000000000000000000",
    output_index: index,
  }
}

pub fn mock_input(output_reference: OutputReference) -> Input {
  Input {
    output_reference,
    output: Output {
      // A minimal payment address backed by a dummy verification-key hash.
      address: address.from_verification_key(
        #"00000000000000000000000000000000000000000000000000000000",
      ),
      value: zero,
      datum: NoDatum,
      reference_script: None,
    },
  }
}

/// The Settings UTxO as a reference input: the settings NFT plus ADA, with
/// `pause_protocol` as the current value.
pub fn mock_settings_input(pause_protocol: Bool) -> Input {
  let current: Data = ProtocolSettings { pause_protocol }
  Input {
    output_reference: mock_output_reference(9),
    output: Output {
      address: address.from_script(test_settings_policy),
      value: from_lovelace(2_000_000)
        |> add(test_settings_policy, test_settings_token_name, 1),
      datum: InlineDatum(SettingsDatum { current, next: None, next_apply: None }),
      reference_script: None,
    },
  }
}

/// A transaction carrying the Settings UTxO as a reference input.
pub fn with_settings(tx: Transaction, pause_protocol: Bool) -> Transaction {
  Transaction { ..tx, reference_inputs: [mock_settings_input(pause_protocol)] }
}
