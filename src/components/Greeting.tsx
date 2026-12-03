import React from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import type { FamilyMember } from '../types';

interface GreetingProps {
  userName?: string;
  members?: FamilyMember[];
}

export const Greeting: React.FC<GreetingProps> = ({ userName = 'bạn', members = [] }) => {
  const previewMembers = members.filter((m) => Boolean(m.avatar)).slice(0, 2);
  const extraCount = Math.max(0, members.length - previewMembers.length);

  return (
    <View style={styles.container}>
      <View>
        <Text style={styles.title}>
          Chào {userName}! 👋
        </Text>
      </View>

      {/* Pill with real family members preview */}
      {members.length > 0 && (
        <View style={styles.pillContainer}>
          {previewMembers.map((m, idx) => (
            <Image
              key={m.id}
              source={{ uri: m.avatar }}
              style={[styles.avatar, idx > 0 && styles.avatarOverlap]}
            />
          ))}
          {extraCount > 0 && (
            <View style={styles.tagBadge}>
              <Text style={styles.tagText}>+{extraCount}</Text>
            </View>
          )}
          {extraCount === 0 && (
            <View style={styles.tagBadge}>
              <Text style={styles.tagText}>{members.length} TV</Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
    marginTop: 2,
  },
  dot: {
    color: '#CBD5E1',
    marginHorizontal: 4,
  },
  pillContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 4,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  avatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  avatarOverlap: {
    marginLeft: -8,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  tagBadge: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    marginLeft: 6,
  },
  tagText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#056839',
  },
});
