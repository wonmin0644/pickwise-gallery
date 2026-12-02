import {Stack} from 'expo-router';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import {GalleryProvider} from '../state/Gallery';
export default function Root(){return <SafeAreaProvider><GalleryProvider><StatusBar style="dark"/><Stack screenOptions={{headerShown:false,contentStyle:{backgroundColor:'#f3f5fb'}}}/></GalleryProvider></SafeAreaProvider>;}
