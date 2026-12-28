import React from 'react';
import {
  Modal,
  View,
  Text,
  Pressable,
  StyleSheet,
  Linking,
} from 'react-native';

type PanelDrawerProps = {
  visible: boolean;
  onClose: () => void;
  onAnnouncements: () => void;
  onLoyaltyProgram: () => void;
  onLoyaltyProgress: () => void;
};

export default function PanelDrawer({
  visible,
  onClose,
  onAnnouncements,
  onLoyaltyProgram,
  onLoyaltyProgress,
}: PanelDrawerProps) {
  const openSupport = () => {
    void Linking.openURL('mailto:lunarisgroup1@gmail.com');
  };

  const item = (label: string, onPress: () => void) => (
    <Pressable
      style={styles.item}
      onPress={() => {
        onClose();
        onPress();
      }}
    >
      <Text style={styles.itemText}>{label}</Text>
      <Text style={styles.arrow}>›</Text>
    </Pressable>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={styles.drawer}>
          <View style={styles.drawerHeader}>
            <Text style={styles.brand}>LUNARIS GROUP</Text>
            <Text style={styles.subtitle}>MENÜ</Text>
          </View>

          {item('Bilgilendirmeler', onAnnouncements)}
          {item('Sadakat Programı', onLoyaltyProgram)}
          {item('Sadakat İlerlemesi', onLoyaltyProgress)}
          {item('Destek İletişim Merkezi', openSupport)}

          <View style={styles.footer}>
            <Text style={styles.email}>lunarisgroup1@gmail.com</Text>
            <Pressable style={styles.closeButton} onPress={onClose}>
              <Text style={styles.closeText}>KAPAT</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(10, 24, 42, 0.45)',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  drawer: {
    width: '82%',
    maxWidth: 340,
    height: '100%',
    backgroundColor: '#FFFFFF',
    paddingTop: 62,
    paddingHorizontal: 20,
    paddingBottom: 24,
    elevation: 12,
  },
  drawerHeader: {
    paddingBottom: 24,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E8EDF2',
  },
  brand: {
    color: '#10243E',
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  subtitle: {
    color: '#B88627',
    fontSize: 11,
    fontWeight: '900',
    marginTop: 7,
    letterSpacing: 1.2,
  },
  item: {
    minHeight: 56,
    borderBottomWidth: 1,
    borderBottomColor: '#EDF0F4',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  itemText: {
    color: '#10243E',
    fontSize: 14,
    fontWeight: '700',
  },
  arrow: {
    color: '#B88627',
    fontSize: 25,
  },
  footer: {
    marginTop: 'auto',
    paddingTop: 20,
    borderTopWidth: 1,
    borderTopColor: '#E8EDF2',
  },
  email: {
    color: '#68768A',
    fontSize: 12,
    marginBottom: 16,
  },
  closeButton: {
    backgroundColor: '#10243E',
    padding: 13,
    borderRadius: 9,
    alignItems: 'center',
  },
  closeText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 12,
  },
});
