import React, { Component, ErrorInfo, ReactNode } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { diagnosticManager } from './DiagnosticManager';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    this.setState({ error, errorInfo });
    diagnosticManager.recordError(
      'React Render Crash',
      error?.message || String(error),
      (error?.stack || '') + '\n' + (errorInfo?.componentStack || '')
    );
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  override render() {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <Text style={styles.icon}>🐞</Text>
          <Text style={styles.title}>Application Component Error</Text>
          <Text style={styles.subtitle}>
            A runtime exception was caught by the diagnostic system:
          </Text>

          <ScrollView style={styles.errorBox}>
            <Text style={styles.errorMessage}>
              {this.state.error?.message || 'Unknown Exception'}
            </Text>
            {this.state.error?.stack ? (
              <Text style={styles.stackTrace}>{this.state.error.stack}</Text>
            ) : null}
            {this.state.errorInfo?.componentStack ? (
              <Text style={styles.stackTrace}>
                {this.state.errorInfo.componentStack}
              </Text>
            ) : null}
          </ScrollView>

          <TouchableOpacity style={styles.button} onPress={this.handleReset}>
            <Text style={styles.buttonText}>Restart & Recover Component</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    backgroundColor: '#0F172A',
  },
  icon: {
    fontSize: 48,
    marginBottom: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: '#EF4444',
    marginBottom: 6,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
    marginBottom: 16,
  },
  errorBox: {
    maxHeight: 280,
    width: '100%',
    backgroundColor: '#020617',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 8,
    padding: 12,
    marginBottom: 20,
  },
  errorMessage: {
    color: '#FDE047',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
    fontFamily: 'monospace',
  },
  stackTrace: {
    color: '#94A3B8',
    fontSize: 10,
    fontFamily: 'monospace',
    lineHeight: 14,
  },
  button: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
});
