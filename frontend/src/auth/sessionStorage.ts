import AsyncStorage from '@react-native-async-storage/async-storage';

const ACCESS_TOKEN_KEY = 'roomforus.accessToken';

export const authSessionStorage = {
  getToken: () => AsyncStorage.getItem(ACCESS_TOKEN_KEY),
  saveToken: (token: string) => AsyncStorage.setItem(ACCESS_TOKEN_KEY, token),
  clear: () => AsyncStorage.removeItem(ACCESS_TOKEN_KEY),
};
