import type { Metadata } from 'next'
import '@fontsource-variable/inter/index.css'
import './style.css'
export const metadata: Metadata = {
  title: 'RecoveryOps · Private order check',
  description:
    'Compare the item you ordered with what arrived, prepare a message to the seller and check your refund or exchange on your device.',
  icons: { icon: '/icon.svg' },
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
