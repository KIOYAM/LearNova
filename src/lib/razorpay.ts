/**
 * Razorpay Checkout loader.
 *
 * Only called when the server returned a real gateway order (RAZORPAY_KEY_ID configured);
 * otherwise the app uses the manual/UPI flow. The script is injected once and reused.
 */

type RazorpayInstance = { open: () => void };
type RazorpayCtor = new (options: Record<string, unknown>) => RazorpayInstance;

export type CheckoutOptions = {
  keyId: string;
  orderId: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  onPaid: () => void;
};

export async function openRazorpayCheckout(options: CheckoutOptions): Promise<void> {
  const scope = window as unknown as { Razorpay?: RazorpayCtor };
  if (!scope.Razorpay) {
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Could not load the payment window.'));
      document.head.appendChild(script);
    });
  }
  const Ctor = (window as unknown as { Razorpay: RazorpayCtor }).Razorpay;
  new Ctor({
    key: options.keyId,
    order_id: options.orderId,
    amount: Math.round(options.amount * 100),
    currency: options.currency,
    name: 'Learnova',
    description: options.description,
    theme: { color: '#0B57FF' },
    handler: options.onPaid,
  }).open();
}
