// CIP-30 wallet connection. BrowserWallet.enable() returns a connected wallet;
// its underlying ._walletInstance is the raw CIP-30 api, which is exactly the
// TxWallet the off-chain GarantiaContract's builder takes (so built.sign()
// prompts the extension and built.submit() goes through the provider).
import { BrowserWallet, deserializeAddress, type TxWallet } from "@meshsdk/core";

export type WalletOption = { name: string; icon: string; version: string };

export type ConnectedWallet = {
  name: string;
  /** The raw CIP-30 api, usable directly as the contract's TxWallet. */
  api: TxWallet;
  changeAddress: string;
  paymentKeyHash: string;
  networkId: number;
};

export function availableWallets(): WalletOption[] {
  return BrowserWallet.getInstalledWallets().map((w) => ({
    name: w.name,
    icon: w.icon,
    version: w.version,
  }));
}

export async function connectWallet(name: string): Promise<ConnectedWallet> {
  const wallet = await BrowserWallet.enable(name);
  const changeAddress = await wallet.getChangeAddress();
  const networkId = await wallet.getNetworkId();
  const { pubKeyHash } = deserializeAddress(changeAddress);
  return {
    name,
    // The builder accepts a CIP-30 api as its payer; BrowserWallet exposes it.
    api: wallet._walletInstance as unknown as TxWallet,
    changeAddress,
    paymentKeyHash: pubKeyHash,
    networkId,
  };
}
