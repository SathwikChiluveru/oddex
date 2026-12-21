import './globals.css';
import { WalletProvider } from './Wallet';
import { MarketsProvider } from './Markets';

export const metadata = { title: 'Oddex — predictions with friends', description: 'Prediction markets for friend groups, settled by judges you choose, on Solana devnet.' };
export default function RootLayout({ children }) {
  return <html lang="en"><body><WalletProvider><MarketsProvider>{children}</MarketsProvider></WalletProvider></body></html>;
}
