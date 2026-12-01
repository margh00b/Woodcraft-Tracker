import React, {
  forwardRef,
  ReactNode,
  useRef,
  useImperativeHandle,
  useState,
  useEffect,
} from "react";
import {
  View,
  ScrollView,
  Platform,
  KeyboardAvoidingView,
  Keyboard,
  ScrollViewProps,
  findNodeHandle,
  TextInput,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface KeyboardAwareContainerProps extends ScrollViewProps {
  children: ReactNode;
  className?: string;
  keyboardVerticalOffset?: number;
  enabled?: boolean;
}

export const KeyboardAwareContainer = forwardRef<
  ScrollView,
  KeyboardAwareContainerProps
>(
  (
    {
      children,
      className = "flex-1 px-5 pt-5",
      contentContainerStyle,
      keyboardVerticalOffset = 0,
      enabled = true,
      ...scrollViewProps
    },
    ref,
  ) => {
    const insets = useSafeAreaInsets();
    const internalRef = useRef<ScrollView>(null);
    const [keyboardHeight, setKeyboardHeight] = useState(0);

    useImperativeHandle(ref, () => internalRef.current as ScrollView);

    useEffect(() => {
      const showEvent =
        Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
      const hideEvent =
        Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

      const showSub = Keyboard.addListener(showEvent, (e) => {
        setKeyboardHeight(e.endCoordinates.height);
      });
      const hideSub = Keyboard.addListener(hideEvent, () => {
        setKeyboardHeight(0);
      });

      return () => {
        showSub.remove();
        hideSub.remove();
      };
    }, []);
    useEffect(() => {
      if (!enabled) return;
      const subscription = Keyboard.addListener(
        Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
        () => {
          const focusedInput = TextInput.State.currentlyFocusedInput();

          if (!focusedInput) return;

          internalRef.current?.scrollResponderScrollNativeHandleToKeyboard(
            focusedInput as any,
            350,
            true,
          );
        },
      );

      return () => subscription.remove();
    }, [enabled]);
    useEffect(() => {
      if (Platform.OS !== "web" || !enabled) return;

      const scrollFocusedInput = () => {
        const activeElement = document.activeElement;

        if (!(activeElement instanceof HTMLElement)) return;

        const tagName = activeElement.tagName;

        if (tagName !== "INPUT" && tagName !== "TEXTAREA") return;

        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            activeElement.scrollIntoView({
              behavior: "smooth",
              block: "nearest",
              inline: "nearest",
            });
          });
        });
      };

      const handleFocus = (event: FocusEvent) => {
        const target = event.target;

        if (
          target instanceof HTMLElement &&
          (target.tagName === "INPUT" || target.tagName === "TEXTAREA")
        ) {
          scrollFocusedInput();
        }
      };

      const viewport = window.visualViewport;

      document.addEventListener("focusin", handleFocus);

      viewport?.addEventListener("resize", scrollFocusedInput);
      viewport?.addEventListener("scroll", scrollFocusedInput);

      return () => {
        document.removeEventListener("focusin", handleFocus);
        viewport?.removeEventListener("resize", scrollFocusedInput);
        viewport?.removeEventListener("scroll", scrollFocusedInput);
      };
    }, [enabled]);
    return (
      <View style={{ flex: 1 }}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          keyboardVerticalOffset={keyboardVerticalOffset}
        >
          <ScrollView
            ref={internalRef}
            className={className}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
            contentContainerStyle={[
              {
                flexGrow: 1,
                paddingBottom:
                  insets.bottom +
                  (Platform.OS !== "web" && keyboardHeight > 0 ? keyboardHeight + 40 : 20),
              },
              contentContainerStyle,
            ]}
            {...scrollViewProps}
          >
            <View style={{ flex: 1 }}>{children}</View>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    );
  },
);
