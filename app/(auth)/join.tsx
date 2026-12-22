import { Redirect } from 'expo-router';

/** The short link behind the booth's QR code. */
export default function Join() {
  return <Redirect href="/sign-up" />;
}
