import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { DMSerifDisplay_400Regular } from '@expo-google-fonts/dm-serif-display/400Regular';
import { DMSans_500Medium } from '@expo-google-fonts/dm-sans/500Medium';
import { DMSans_700Bold } from '@expo-google-fonts/dm-sans/700Bold';
import { AuthProvider } from '../context/AuthContext';
import { COLORS, FONTS } from '../constants/theme';

const RootLayout = () => {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: (failureCount, error) => {
              if (error?.status && error.status >= 400 && error.status < 500) {
                return false;
              }
              return failureCount < 2;
            },
            staleTime: 30_000,
          },
        },
      })
  );

  const [fontsLoaded, fontError] = useFonts({
    DMSerifDisplay_400Regular,
    DMSans_500Medium,
    DMSans_700Bold,
  });

  if (!fontsLoaded && !fontError) {
    return <View style={styles.splashFill} />;
  }

  const sharedHeaderOptions = {
    headerTransparent: false,
    headerBackButtonDisplayMode: 'minimal',
    headerTintColor: COLORS.ink,
    headerStyle: { backgroundColor: COLORS.surface },
    headerTitleStyle: {
      color: COLORS.ink,
      fontSize: 22,
      fontFamily: fontsLoaded ? FONTS.serif : undefined,
    },
  };

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <StatusBar style="dark" />
          {/* Root Stack Navigator */}
          <Stack screenOptions={sharedHeaderOptions}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="pin/[id]" options={{ title: 'Pin Detail' }} />
            <Stack.Screen name="pin/edit/[id]" options={{ title: 'Edit Pin' }} />
            <Stack.Screen name="auth/login" options={{ title: 'Sign in' }} />
            <Stack.Screen name="auth/register" options={{ title: 'Create account' }} />
            <Stack.Screen name="board/create" options={{ title: 'Create board' }} />
            <Stack.Screen name="board/[id]" options={{ title: 'Board' }} />
            <Stack.Screen name="board/edit/[id]" options={{ title: 'Edit board' }} />
            <Stack.Screen name="user/[id]" options={{ title: 'Creator' }} />
            <Stack.Screen name="profile/edit" options={{ title: 'Edit profile' }} />
            <Stack.Screen name="creator/index" options={{ title: 'Creator Studio' }} />
            <Stack.Screen name="creator/enroll" options={{ title: 'Creator Program' }} />
            <Stack.Screen name="creator/post/[id]" options={{ title: 'Post analytics' }} />
            <Stack.Screen name="creator/rewards" options={{ title: 'Reward history' }} />
          </Stack>
          {/* End Root Stack Navigator */}
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
};

const styles = StyleSheet.create({
  splashFill: {
    flex: 1,
    backgroundColor: COLORS.surface,
  },
});

export default RootLayout;
