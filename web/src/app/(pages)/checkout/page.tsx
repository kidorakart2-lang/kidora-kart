import CheckoutPage from '@/app/(sections)/Checkout';
import React from 'react'



export const metadata = {
  robots: { index: false, follow: false },
    title: "Checkout",
    description:
      "Checkout Page",
  };

export default function page() {
  return (
    <CheckoutPage/>
  )
}
