// First, so the location task exists even when the system starts the app without a screen.
import "./src/lib/background-sharing";
import { registerRootComponent } from "expo";
import App from "./App";

registerRootComponent(App);
