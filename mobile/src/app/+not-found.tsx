import { useRouter } from "expo-router";
import { Button, Card, Hint, Page } from "@/components/ui";

export default function NotFoundScreen() {
  const router = useRouter();
  return (
    <Page>
      <Card title="Page not found">
        <Hint>That link doesn&apos;t lead anywhere in the app.</Hint>
        <Button onPress={() => router.replace("/")}>Go home</Button>
      </Card>
    </Page>
  );
}
