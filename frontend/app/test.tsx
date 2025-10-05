import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Speech from 'expo-speech';
import { Ionicons } from '@expo/vector-icons';

const EXPO_BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface GestureResponse {
  success: boolean;
  hands: Array<{
    landmarks: Array<{ x: number; y: number; z: number }>;
    handedness: string;
    confidence: number;
  }>;
  gesture_prediction?: string;
  confidence?: number;
  message: string;
}

export default function TestPage() {
  const [testResults, setTestResults] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const addTestResult = (message: string) => {
    setTestResults(prev => [`${new Date().toLocaleTimeString()}: ${message}`, ...prev]);
  };

  // Test backend connection
  const testBackendConnection = async () => {
    setIsLoading(true);
    try {
      const response = await fetch(`${EXPO_BACKEND_URL}/api/`);
      const data = await response.json();
      addTestResult(`✅ Backend connected: ${data.message}`);
    } catch (error) {
      addTestResult(`❌ Backend connection failed: ${error}`);
    } finally {
      setIsLoading(false);
    }
  };

  // Test gesture library endpoint
  const testGestureLibrary = async () => {
    setIsLoading(true);
    try {
      const response = await fetch(`${EXPO_BACKEND_URL}/api/gesture-library`);
      const data = await response.json();
      addTestResult(`✅ Gesture library loaded: ${data.total_gestures} gestures available`);
    } catch (error) {
      addTestResult(`❌ Gesture library failed: ${error}`);
    } finally {
      setIsLoading(false);
    }
  };

  // Test gesture detection with sample data
  const testGestureDetection = async () => {
    setIsLoading(true);
    try {
      // Create a simple test image (1x1 pixel base64)
      const sampleBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      
      const response = await fetch(`${EXPO_BACKEND_URL}/api/detect-gesture`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          image_data: sampleBase64,
        }),
      });

      const data: GestureResponse = await response.json();
      if (data.success) {
        addTestResult(`✅ Gesture detection working: ${data.message}`);
        if (data.gesture_prediction) {
          addTestResult(`🤏 Detected gesture: ${data.gesture_prediction} (confidence: ${Math.round((data.confidence || 0) * 100)}%)`);
        }
      } else {
        addTestResult(`⚠️ Gesture detection response: ${data.message}`);
      }
    } catch (error) {
      addTestResult(`❌ Gesture detection failed: ${error}`);
    } finally {
      setIsLoading(false);
    }
  };

  // Test text-to-speech (frontend)
  const testFrontendTTS = async () => {
    setIsLoading(true);
    try {
      await Speech.speak('Hello from Smart Communications!', {
        language: 'en-US',
        pitch: 1.0,
        rate: 0.8,
      });
      addTestResult('✅ Frontend TTS working');
    } catch (error) {
      addTestResult(`❌ Frontend TTS failed: ${error}`);
    } finally {
      setIsLoading(false);
    }
  };

  // Test backend TTS
  const testBackendTTS = async () => {
    setIsLoading(true);
    try {
      const response = await fetch(`${EXPO_BACKEND_URL}/api/speak`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text: 'Backend TTS test successful!',
          rate: 150,
        }),
      });

      const data = await response.json();
      if (data.success) {
        addTestResult('✅ Backend TTS working');
      } else {
        addTestResult('❌ Backend TTS failed');
      }
    } catch (error) {
      addTestResult(`❌ Backend TTS failed: ${error}`);
    } finally {
      setIsLoading(false);
    }
  };

  // Run all tests
  const runAllTests = async () => {
    setTestResults([]);
    addTestResult('🚀 Starting comprehensive tests...');
    
    await testBackendConnection();
    await new Promise(resolve => setTimeout(resolve, 500));
    
    await testGestureLibrary();
    await new Promise(resolve => setTimeout(resolve, 500));
    
    await testGestureDetection();
    await new Promise(resolve => setTimeout(resolve, 500));
    
    await testFrontendTTS();
    await new Promise(resolve => setTimeout(resolve, 500));
    
    await testBackendTTS();
    
    addTestResult('✅ All tests completed!');
  };

  const clearResults = () => {
    setTestResults([]);
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Smart Communications Test</Text>
        <Text style={styles.subtitle}>API & Feature Testing</Text>
      </View>

      {/* Test Buttons */}
      <View style={styles.buttonContainer}>
        <TouchableOpacity
          style={[styles.testButton, styles.primaryButton]}
          onPress={runAllTests}
          disabled={isLoading}
        >
          <Ionicons name="play" size={20} color="#FFF" />
          <Text style={styles.buttonText}>Run All Tests</Text>
        </TouchableOpacity>

        <View style={styles.buttonRow}>
          <TouchableOpacity
            style={[styles.testButton, styles.secondaryButton]}
            onPress={testBackendConnection}
            disabled={isLoading}
          >
            <Text style={styles.smallButtonText}>Backend</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.testButton, styles.secondaryButton]}
            onPress={testGestureLibrary}
            disabled={isLoading}
          >
            <Text style={styles.smallButtonText}>Gestures</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.testButton, styles.secondaryButton]}
            onPress={testGestureDetection}
            disabled={isLoading}
          >
            <Text style={styles.smallButtonText}>Detection</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.buttonRow}>
          <TouchableOpacity
            style={[styles.testButton, styles.secondaryButton]}
            onPress={testFrontendTTS}
            disabled={isLoading}
          >
            <Text style={styles.smallButtonText}>Frontend TTS</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.testButton, styles.secondaryButton]}
            onPress={testBackendTTS}
            disabled={isLoading}
          >
            <Text style={styles.smallButtonText}>Backend TTS</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.testButton, styles.clearButton]}
            onPress={clearResults}
          >
            <Ionicons name="trash" size={16} color="#FFF" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Loading Indicator */}
      {isLoading && (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#4A90E2" />
          <Text style={styles.loadingText}>Testing...</Text>
        </View>
      )}

      {/* Test Results */}
      <View style={styles.resultsContainer}>
        <Text style={styles.resultsTitle}>Test Results:</Text>
        <ScrollView style={styles.resultsList} showsVerticalScrollIndicator={false}>
          {testResults.map((result, index) => (
            <View key={index} style={styles.resultItem}>
              <Text style={styles.resultText}>{result}</Text>
            </View>
          ))}
          {testResults.length === 0 && (
            <Text style={styles.noResults}>No tests run yet. Tap "Run All Tests" to begin.</Text>
          )}
        </ScrollView>
      </View>

      {/* Backend URL Info */}
      <View style={styles.infoContainer}>
        <Text style={styles.infoText}>Backend URL: {EXPO_BACKEND_URL}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0A0A0B',
  },
  header: {
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#FFF',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 16,
    color: '#999',
  },
  buttonContainer: {
    padding: 20,
  },
  testButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    marginBottom: 12,
  },
  primaryButton: {
    backgroundColor: '#4A90E2',
  },
  secondaryButton: {
    backgroundColor: '#333',
    flex: 1,
    marginHorizontal: 4,
  },
  clearButton: {
    backgroundColor: '#FF6B6B',
    flex: 0,
    paddingHorizontal: 12,
  },
  buttonText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  smallButtonText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '600',
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  loadingContainer: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  loadingText: {
    color: '#FFF',
    marginTop: 8,
    fontSize: 14,
  },
  resultsContainer: {
    flex: 1,
    padding: 20,
    paddingTop: 0,
  },
  resultsTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFF',
    marginBottom: 12,
  },
  resultsList: {
    flex: 1,
    backgroundColor: '#111',
    borderRadius: 12,
    padding: 12,
  },
  resultItem: {
    marginBottom: 8,
    padding: 8,
    backgroundColor: '#1A1A1A',
    borderRadius: 8,
  },
  resultText: {
    color: '#FFF',
    fontSize: 14,
    fontFamily: 'monospace',
  },
  noResults: {
    color: '#666',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 20,
  },
  infoContainer: {
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.1)',
  },
  infoText: {
    color: '#666',
    fontSize: 12,
    textAlign: 'center',
  },
});