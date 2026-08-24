import React, {useEffect, useState} from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ListRenderItem,
} from 'react-native';
import {
  SafeAreaProvider,
  SafeAreaView,
} from 'react-native-safe-area-context';
import VoiceEntryButton from './src/components/VoiceEntryButton';
import {getAllCustomers} from './src/services/customerService';
import {resolveCustomer} from './src/services/customerResolutionService';
import {parseTransaction} from './src/services/llmService';
import {addTransaction} from './src/services/transactionService';
import {speak} from './src/services/ttsService';
import type {Customer, TransactionType} from './src/types/models';

const getErrorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

const formatBalance = (balance: number) =>
  `Rs ${Number(balance || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

function UdhaarScreen() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(
    null,
  );
  const [amount, setAmount] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState('');

  const selectedCustomer = customers.find(
    customer => customer.id === selectedCustomerId,
  );

  const refreshCustomers = async () => {
    const customerList = await getAllCustomers();
    setCustomers(customerList);
    setSelectedCustomerId(currentId => {
      if (customerList.some(customer => customer.id === currentId)) {
        return currentId;
      }

      return customerList[0]?.id ?? null;
    });
  };

  useEffect(() => {
    let isActive = true;

    getAllCustomers()
      .then(customerList => {
        if (!isActive) {
          return;
        }

        setCustomers(customerList);
        setSelectedCustomerId(customerList[0]?.id ?? null);
      })
      .catch(error => {
        if (isActive) {
          setMessage(error.message || 'Customers load nahi ho paaye');
        }
      })
      .finally(() => {
        if (isActive) {
          setIsLoading(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, []);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    setMessage('');

    try {
      await refreshCustomers();
    } catch (error: unknown) {
      setMessage(getErrorMessage(error, 'Customers refresh nahi ho paaye'));
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleTransaction = async (type: TransactionType) => {
    if (!selectedCustomer) {
      setMessage('Pehle customer select karein');
      return;
    }

    setIsSaving(true);
    setMessage('');

    try {
      await addTransaction(selectedCustomer.id, amount, type, null);
      await refreshCustomers();
      setAmount('');
      setMessage(
        type === 'credit'
          ? `${selectedCustomer.name} ko udhaar diya gaya`
          : `${selectedCustomer.name} se udhaar wapas mila`,
      );
    } catch (error: unknown) {
      setMessage(getErrorMessage(error, 'Transaction save nahi ho paaya'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleVoiceTransaction = async (transcription: string) => {
    setIsSaving(true);
    setMessage('Transaction samjha ja raha hai...');

    try {
      const parsed = await parseTransaction(
        transcription,
        customers.map(customer => customer.name),
      );

      if (parsed.confidence === 'low') {
        const retryMessage = 'Naam ya amount clear nahi hua, dobara boliye';
        setMessage(retryMessage);
        try {
          await speak(retryMessage);
        } catch (speechError) {
          console.error('[voice-entry] Retry speech failed', speechError);
        }
        return;
      }

      setMessage(`${parsed.name} ka customer check ho raha hai...`);
      const customer = await resolveCustomer(parsed.name);
      const transactionType: TransactionType =
        parsed.type === 'given' ? 'credit' : 'debit';

      await addTransaction(
        customer.id,
        parsed.amount,
        transactionType,
        transcription,
      );
      await refreshCustomers();
      setSelectedCustomerId(customer.id);

      const confirmation =
        transactionType === 'credit'
          ? `${customer.name} ko ${parsed.amount} rupaye udhaar diye gaye`
          : `${customer.name} se ${parsed.amount} rupaye wapas mile`;
      setMessage(confirmation);

      try {
        await speak(confirmation);
      } catch (speechError) {
        console.error('[voice-entry] Confirmation speech failed', speechError);
        setMessage(`${confirmation}. Confirmation awaaz nahi chal paayi`);
      }
    } catch (error: unknown) {
      const errorMessage = getErrorMessage(
        error,
        'Voice transaction save nahi ho paaya',
      );
      setMessage(errorMessage);
      throw error;
    } finally {
      setIsSaving(false);
    }
  };

  const renderCustomer: ListRenderItem<Customer> = ({item}) => {
    const isSelected = item.id === selectedCustomerId;
    const balance = Number(item.balance || 0);

    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{selected: isSelected}}
        onPress={() => {
          setSelectedCustomerId(item.id);
          setMessage('');
        }}
        style={[styles.customerRow, isSelected && styles.customerRowSelected]}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{item.name.charAt(0).toUpperCase()}</Text>
        </View>
        <View style={styles.customerDetails}>
          <Text style={styles.customerName}>{item.name}</Text>
          <Text style={styles.customerPhone}>{item.phone || 'Phone nahi diya'}</Text>
        </View>
        <View style={styles.balanceBlock}>
          <Text style={styles.balanceLabel}>Balance</Text>
          <Text
            style={[
              styles.balanceValue,
              balance > 0 && styles.balanceDue,
              balance < 0 && styles.balanceAdvance,
            ]}>
            {formatBalance(balance)}
          </Text>
        </View>
      </Pressable>
    );
  };

  const header = (
    <View>
      <VoiceEntryButton onTranscription={handleVoiceTransaction} />
      {message ? <Text style={styles.message}>{message}</Text> : null}

      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>DAILY LEDGER</Text>
          <Text style={styles.title}>Udhaar Khata</Text>
        </View>
        <View style={styles.countBadge}>
          <Text style={styles.count}>{customers.length}</Text>
          <Text style={styles.countLabel}>customers</Text>
        </View>
      </View>

      <View style={styles.listHeading}>
        <Text style={styles.sectionTitle}>Customers</Text>
        <Text style={styles.selectionHint}>Transaction ke liye select karein</Text>
      </View>
    </View>
  );

  const footer = (
    <View style={styles.transactionSection}>
      <Text style={styles.sectionTitle}>Transaction</Text>
      {selectedCustomer ? (
        <Text style={styles.selectedText}>
          Selected: <Text style={styles.selectedName}>{selectedCustomer.name}</Text>
        </Text>
      ) : (
        <Text style={styles.selectedText}>Koi customer selected nahi hai</Text>
      )}
      <TextInput
        accessibilityLabel="Transaction amount"
        keyboardType="decimal-pad"
        onChangeText={setAmount}
        placeholder="Amount"
        placeholderTextColor="#7b817d"
        style={[styles.input, styles.amountInput]}
        value={amount}
      />
      <View style={styles.actionRow}>
        <Pressable
          accessibilityLabel="Udhaar diya"
          accessibilityRole="button"
          disabled={isSaving || !selectedCustomer || !amount.trim()}
          onPress={() => handleTransaction('credit')}
          style={({pressed}) => [
            styles.actionButton,
            styles.creditButton,
            pressed && styles.buttonPressed,
            (isSaving || !selectedCustomer || !amount.trim()) &&
              styles.buttonDisabled,
          ]}>
          <Text style={styles.actionButtonText}>Udhaar Diya</Text>
        </Pressable>
        <Pressable
          accessibilityLabel="Udhaar wapas"
          accessibilityRole="button"
          disabled={isSaving || !selectedCustomer || !amount.trim()}
          onPress={() => handleTransaction('debit')}
          style={({pressed}) => [
            styles.actionButton,
            styles.debitButton,
            pressed && styles.buttonPressed,
            (isSaving || !selectedCustomer || !amount.trim()) &&
              styles.buttonDisabled,
          ]}>
          <Text style={styles.actionButtonText}>Udhaar Wapas</Text>
        </Pressable>
      </View>
    </View>
  );

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator color="#176b52" size="large" />
        <Text style={styles.loadingText}>Khata load ho raha hai...</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.screen}>
      <FlatList
        contentContainerStyle={styles.content}
        data={customers}
        keyboardShouldPersistTaps="handled"
        keyExtractor={item => String(item.id)}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>Abhi koi customer nahi</Text>
            <Text style={styles.emptyText}>
              Voice entry se pehla transaction boliye.
            </Text>
          </View>
        }
        ListFooterComponent={footer}
        ListHeaderComponent={header}
        onRefresh={handleRefresh}
        refreshing={isRefreshing}
        renderItem={renderCustomer}
      />
    </KeyboardAvoidingView>
  );
}

function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView edges={['top']} style={styles.safeArea}>
        <UdhaarScreen />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: '#f4f6f2',
    flex: 1,
  },
  screen: {
    backgroundColor: '#f4f6f2',
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingBottom: 144,
  },
  header: {
    alignItems: 'center',
    borderBottomColor: '#d7ddd8',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  eyebrow: {
    color: '#176b52',
    fontFamily: 'sans-serif-medium',
    fontSize: 11,
    letterSpacing: 0,
  },
  title: {
    color: '#17211c',
    fontFamily: 'serif',
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: 0,
    marginTop: 2,
  },
  countBadge: {
    alignItems: 'flex-end',
  },
  count: {
    color: '#17211c',
    fontSize: 22,
    fontWeight: '700',
  },
  countLabel: {
    color: '#626b65',
    fontSize: 12,
  },
  sectionTitle: {
    color: '#17211c',
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 0,
    marginBottom: 12,
  },
  input: {
    backgroundColor: '#f9faf8',
    borderColor: '#bdc7c0',
    borderRadius: 6,
    borderWidth: 1,
    color: '#17211c',
    fontSize: 16,
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 10,
  },
  buttonPressed: {
    opacity: 0.78,
  },
  buttonDisabled: {
    opacity: 0.42,
  },
  listHeading: {
    alignItems: 'baseline',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: 8,
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  selectionHint: {
    color: '#626b65',
    fontSize: 11,
  },
  customerRow: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#d7ddd8',
    borderRadius: 6,
    borderWidth: 1,
    flexDirection: 'row',
    marginBottom: 8,
    marginHorizontal: 20,
    minHeight: 72,
    padding: 12,
  },
  customerRowSelected: {
    backgroundColor: '#edf7f1',
    borderColor: '#176b52',
    borderWidth: 2,
    padding: 11,
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: '#dce9e2',
    borderRadius: 22,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  avatarText: {
    color: '#176b52',
    fontSize: 18,
    fontWeight: '800',
  },
  customerDetails: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 12,
  },
  customerName: {
    color: '#17211c',
    fontSize: 16,
    fontWeight: '700',
  },
  customerPhone: {
    color: '#626b65',
    fontSize: 13,
    marginTop: 3,
  },
  balanceBlock: {
    alignItems: 'flex-end',
    maxWidth: '38%',
  },
  balanceLabel: {
    color: '#626b65',
    fontSize: 11,
  },
  balanceValue: {
    color: '#454d48',
    fontSize: 14,
    fontWeight: '800',
    marginTop: 3,
  },
  balanceDue: {
    color: '#a23b32',
  },
  balanceAdvance: {
    color: '#176b52',
  },
  emptyState: {
    alignItems: 'center',
    marginHorizontal: 20,
    paddingHorizontal: 20,
    paddingVertical: 28,
  },
  emptyTitle: {
    color: '#27332c',
    fontSize: 16,
    fontWeight: '700',
  },
  emptyText: {
    color: '#626b65',
    fontSize: 13,
    marginTop: 5,
  },
  transactionSection: {
    backgroundColor: '#ffffff',
    borderColor: '#d7ddd8',
    borderTopWidth: 1,
    marginTop: 14,
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  selectedText: {
    color: '#626b65',
    fontSize: 14,
    marginBottom: 12,
    marginTop: -4,
  },
  selectedName: {
    color: '#17211c',
    fontWeight: '700',
  },
  amountInput: {
    fontSize: 20,
    fontWeight: '700',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionButton: {
    alignItems: 'center',
    borderRadius: 6,
    flex: 1,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 10,
  },
  creditButton: {
    backgroundColor: '#a23b32',
  },
  debitButton: {
    backgroundColor: '#176b52',
  },
  actionButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  message: {
    color: '#39423d',
    fontSize: 13,
    marginTop: 12,
    textAlign: 'center',
  },
  loadingContainer: {
    alignItems: 'center',
    backgroundColor: '#f4f6f2',
    flex: 1,
    justifyContent: 'center',
  },
  loadingText: {
    color: '#626b65',
    fontSize: 14,
    marginTop: 12,
  },
});

export default App;
