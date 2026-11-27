import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  TextInput,
  StyleSheet,
  Alert,
  Modal,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  NativeModules,
} from 'react-native';
import { useApp } from '../../app/AppProvider';
import { CalendarEventType } from '@familyvault/domain';

type OrganizerTab = 'HUB' | 'CALENDAR' | 'TASKS' | 'SHOPPING' | 'NOTES';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

interface SubtaskItem {
  id: string;
  title: string;
  isCompleted: boolean;
}

export const OrganizerScreen: React.FC = () => {
  const { services, t, colors, lang } = useApp();
  const [tab, setTab] = useState<OrganizerTab>('HUB');

  // Main collections
  const [events, setEvents] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [shoppingLists, setShoppingLists] = useState<any[]>([]);
  const [notes, setNotes] = useState<any[]>([]);
  const [reminders, setReminders] = useState<any[]>([]);
  const [familyMembers, setFamilyMembers] = useState<any[]>([]);

  // ---------------------------------------------------------------------------
  // Date & Time Picker Modal State (Reusable for Events, Tasks, Reminders)
  // ---------------------------------------------------------------------------
  const [isDateTimePickerVisible, setIsDateTimePickerVisible] = useState(false);
  const [pickerTargetDate, setPickerTargetDate] = useState<Date>(new Date());
  const [pickerHour, setPickerHour] = useState(10);
  const [pickerMinute, setPickerMinute] = useState(0);
  const [pickerIsPm, setPickerIsPm] = useState(false);
  const [onPickerConfirmCallback, setOnPickerConfirmCallback] = useState<((selectedEpoch: number) => void) | null>(null);

  // ---------------------------------------------------------------------------
  // Calendar State
  // ---------------------------------------------------------------------------
  const [currentMonth, setCurrentMonth] = useState<Date>(() => new Date());
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const [calendarMode, setCalendarMode] = useState<'MONTH' | 'AGENDA'>('MONTH');
  const [isEventModalVisible, setIsEventModalVisible] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [eventTitle, setEventTitle] = useState('');
  const [eventDesc, setEventDesc] = useState('');
  const [eventType, setEventType] = useState<CalendarEventType>(CalendarEventType.GENERAL);
  const [eventStartEpoch, setEventStartEpoch] = useState<number>(() => Date.now());
  const [eventDurationMins, setEventDurationMins] = useState(60);
  const [eventReminderMins, setEventReminderMins] = useState(15);
  const [eventRecurrence, setEventRecurrence] = useState<'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY'>('NONE');

  // ---------------------------------------------------------------------------
  // Tasks State
  // ---------------------------------------------------------------------------
  const [taskFilter, setTaskFilter] = useState<'ALL' | 'TODAY' | 'PENDING' | 'COMPLETED' | 'HIGH'>('ALL');
  const [isTaskModalVisible, setIsTaskModalVisible] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskPriority, setTaskPriority] = useState<'HIGH' | 'MED' | 'LOW'>('MED');
  const [taskDueEpoch, setTaskDueEpoch] = useState<number | null>(null);
  const [taskAssigneeId, setTaskAssigneeId] = useState<string>('');
  const [taskSubtasks, setTaskSubtasks] = useState<SubtaskItem[]>([]);
  const [newSubtaskInput, setNewSubtaskInput] = useState('');
  const [taskRecurrence, setTaskRecurrence] = useState<'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY'>('NONE');

  // ---------------------------------------------------------------------------
  // Shopping State
  // ---------------------------------------------------------------------------
  const [activeShoppingListId, setActiveShoppingListId] = useState<string | null>(null);
  const [isShoppingListModalVisible, setIsShoppingListModalVisible] = useState(false);
  const [newShoppingListTitle, setNewShoppingListTitle] = useState('');
  const [newShoppingListBudget, setNewShoppingListBudget] = useState('');
  const [isAddShoppingItemModalVisible, setIsAddShoppingItemModalVisible] = useState(false);
  const [shopItemName, setShopItemName] = useState('');
  const [shopItemQty, setShopItemQty] = useState('1');
  const [shopItemPrice, setShopItemPrice] = useState('');
  const [shopItemCategory, setShopItemCategory] = useState('Produce');

  // ---------------------------------------------------------------------------
  // Notes State
  // ---------------------------------------------------------------------------
  const [noteSearchQuery, setNoteSearchQuery] = useState('');
  const [isNoteModalVisible, setIsNoteModalVisible] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteAttachment, setNoteAttachment] = useState<{ uri: string; fileName: string; fileSize: number; mimeType: string } | null>(null);

  // ---------------------------------------------------------------------------
  // Data Loader
  // ---------------------------------------------------------------------------
  const loadData = useCallback(async () => {
    try {
      const [eList, tList, sList, nList, rList, members] = await Promise.all([
        services.organizer.getEvents(),
        services.organizer.getTasks(),
        services.organizer.getShoppingLists(),
        services.organizer.getNotes(),
        services.organizer.getReminders(),
        services.userRepo.getAllFamilyMembers().catch(() => []),
      ]);
      setEvents(eList || []);
      setTasks(tList || []);
      setShoppingLists(sList || []);
      setNotes(nList || []);
      setReminders(rList || []);
      setFamilyMembers(members || []);

      if (!activeShoppingListId && sList && sList.length > 0 && sList[0]) {
        setActiveShoppingListId(sList[0].id);
      }
    } catch (e: any) {
      console.warn('Error loading organizer data:', e.message);
    }
  }, [services, activeShoppingListId]);

  useEffect(() => {
    loadData();
    const unsub = services.organizer.addChangeListener(loadData);
    return () => unsub();
  }, [loadData, services]);

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  const isSameDay = (d1: Date, d2: Date) =>
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate();

  const formatTime = (epoch: number) => {
    const d = new Date(epoch);
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  };

  const formatDateLabel = (epoch: number) => {
    const d = new Date(epoch);
    const today = new Date();
    if (isSameDay(d, today)) return lang === 'bn' ? 'আজ' : 'Today';
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    if (isSameDay(d, tomorrow)) return lang === 'bn' ? 'আগামীকাল' : 'Tomorrow';
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  const getCategoryColor = (type: CalendarEventType) => {
    switch (type) {
      case CalendarEventType.BIRTHDAY: return '#E11D48';
      case CalendarEventType.MEDICAL_APPOINTMENT: return '#0284C7';
      case CalendarEventType.FAMILY_GATHERING: return '#D97706';
      case CalendarEventType.ANNIVERSARY: return '#7C3AED';
      default: return colors.primary;
    }
  };

  const getCategoryName = (type: CalendarEventType) => {
    switch (type) {
      case CalendarEventType.BIRTHDAY: return lang === 'bn' ? 'জন্মদিন' : 'Birthday';
      case CalendarEventType.MEDICAL_APPOINTMENT: return lang === 'bn' ? 'ডাক্তার / স্বাস্থ্য' : 'Medical';
      case CalendarEventType.FAMILY_GATHERING: return lang === 'bn' ? 'পারিবারিক আড্ডা' : 'Gathering';
      case CalendarEventType.ANNIVERSARY: return lang === 'bn' ? 'বিবাহবার্ষিকী' : 'Anniversary';
      default: return lang === 'bn' ? 'সাধারণ ইভেন্ট' : 'General';
    }
  };

  const openCustomDateTimePicker = (initialEpoch: number, onConfirm: (epoch: number) => void) => {
    const d = new Date(initialEpoch);
    setPickerTargetDate(d);
    let h = d.getHours();
    const isPm = h >= 12;
    if (h === 0) h = 12;
    else if (h > 12) h -= 12;
    setPickerHour(h);
    setPickerMinute(Math.round(d.getMinutes() / 15) * 15 % 60);
    setPickerIsPm(isPm);
    setOnPickerConfirmCallback(() => onConfirm);
    setIsDateTimePickerVisible(true);
  };

  const handleConfirmDateTimePicker = () => {
    let finalHour = pickerHour;
    if (pickerIsPm) {
      if (finalHour < 12) finalHour += 12;
    } else {
      if (finalHour === 12) finalHour = 0;
    }

    const resDate = new Date(pickerTargetDate);
    resDate.setHours(finalHour, pickerMinute, 0, 0);

    if (onPickerConfirmCallback) {
      onPickerConfirmCallback(resDate.getTime());
    }
    setIsDateTimePickerVisible(false);
  };

  // ---------------------------------------------------------------------------
  // Calendar Grid Computations - Strict 7-Day Rows (No FlexWrap rounding bugs)
  // ---------------------------------------------------------------------------
  const calendarWeeks = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();

    const firstDayIndex = new Date(year, month, 1).getDay(); // 0-6
    const daysInCurrentMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrevMonth = new Date(year, month, 0).getDate();

    const flatDays: Array<{
      date: Date;
      dayNumber: number;
      isCurrentMonth: boolean;
      isToday: boolean;
      isSelected: boolean;
      events: any[];
    }> = [];

    const today = new Date();

    // Previous month filler
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const date = new Date(year, month - 1, daysInPrevMonth - i);
      const dayEvents = events.filter(e => isSameDay(new Date(e.startTimeEpoch), date));
      flatDays.push({
        date,
        dayNumber: daysInPrevMonth - i,
        isCurrentMonth: false,
        isToday: isSameDay(date, today),
        isSelected: isSameDay(date, selectedDate),
        events: dayEvents,
      });
    }

    // Current month days
    for (let i = 1; i <= daysInCurrentMonth; i++) {
      const date = new Date(year, month, i);
      const dayEvents = events.filter(e => isSameDay(new Date(e.startTimeEpoch), date));
      flatDays.push({
        date,
        dayNumber: i,
        isCurrentMonth: true,
        isToday: isSameDay(date, today),
        isSelected: isSameDay(date, selectedDate),
        events: dayEvents,
      });
    }

    // Next month filler
    const remainder = (7 - (flatDays.length % 7)) % 7;
    for (let i = 1; i <= remainder; i++) {
      const date = new Date(year, month + 1, i);
      const dayEvents = events.filter(e => isSameDay(new Date(e.startTimeEpoch), date));
      flatDays.push({
        date,
        dayNumber: i,
        isCurrentMonth: false,
        isToday: isSameDay(date, today),
        isSelected: isSameDay(date, selectedDate),
        events: dayEvents,
      });
    }

    // Split into strict 7-column rows
    const weeks: Array<typeof flatDays> = [];
    for (let i = 0; i < flatDays.length; i += 7) {
      weeks.push(flatDays.slice(i, i + 7));
    }
    return weeks;
  }, [currentMonth, selectedDate, events]);

  const selectedDayEvents = useMemo(() => {
    return events.filter(e => isSameDay(new Date(e.startTimeEpoch), selectedDate));
  }, [events, selectedDate]);

  const upcomingAgendaEvents = useMemo(() => {
    const now = Date.now() - 3600000;
    return [...events]
      .filter(e => e.endTimeEpoch >= now)
      .sort((a, b) => a.startTimeEpoch - b.startTimeEpoch);
  }, [events]);

  // ---------------------------------------------------------------------------
  // Calendar Handlers
  // ---------------------------------------------------------------------------
  const handlePrevMonth = () => {
    setCurrentMonth(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentMonth(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  const handleGoToday = () => {
    const now = new Date();
    setCurrentMonth(now);
    setSelectedDate(now);
  };

  const handleOpenAddEvent = (presetType?: CalendarEventType) => {
    setEditingEventId(null);
    setEventTitle('');
    setEventDesc('');
    setEventType(presetType || CalendarEventType.GENERAL);
    const start = new Date(selectedDate);
    start.setHours(10, 0, 0, 0);
    setEventStartEpoch(start.getTime());
    setEventDurationMins(60);
    setEventReminderMins(15);
    setEventRecurrence('NONE');
    setIsEventModalVisible(true);
  };

  const handleOpenEditEvent = (ev: any) => {
    setEditingEventId(ev.id);
    setEventTitle(ev.title || '');
    setEventDesc(ev.props?.description || '');
    setEventType(ev.type || CalendarEventType.GENERAL);
    setEventStartEpoch(ev.startTimeEpoch);
    const durMins = Math.max(15, Math.round((ev.endTimeEpoch - ev.startTimeEpoch) / 60000));
    setEventDurationMins(durMins);
    setEventReminderMins(ev.props?.reminderMinutesBefore || 15);
    setEventRecurrence(ev.props?.recurrenceRule || 'NONE');
    setIsEventModalVisible(true);
  };

  const handleSaveEvent = async () => {
    if (!eventTitle.trim()) {
      Alert.alert(lang === 'bn' ? 'শিরোনাম প্রয়োজন' : 'Title Required', lang === 'bn' ? 'অনুগ্রহ করে ইভেন্টের নাম লিখুন।' : 'Please enter an event title.');
      return;
    }
    try {
      const endTime = eventStartEpoch + eventDurationMins * 60000;
      if (editingEventId) {
        await services.organizer.updateCalendarEvent(
          editingEventId,
          eventTitle.trim(),
          eventType,
          eventStartEpoch,
          endTime,
          eventDesc.trim() || undefined,
          eventReminderMins
        );
      } else {
        await services.organizer.createEvent(
          eventTitle.trim(),
          eventType,
          eventStartEpoch,
          endTime,
          eventDesc.trim() || undefined,
          eventReminderMins
        );
      }
      setIsEventModalVisible(false);
      await loadData();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleDeleteEvent = (id: string) => {
    Alert.alert(
      t.common.delete,
      lang === 'bn' ? 'ইভেন্টটি মুছে ফেলতে চান?' : 'Delete this event?',
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.common.delete,
          style: 'destructive',
          onPress: async () => {
            try {
              await services.organizer.deleteCalendarEvent(id);
              await loadData();
            } catch (e: any) {
              Alert.alert('Error', e.message);
            }
          },
        },
      ]
    );
  };

  // ---------------------------------------------------------------------------
  // Tasks Handlers
  // ---------------------------------------------------------------------------
  const filteredTasks = useMemo(() => {
    const today = new Date();
    return tasks.filter(task => {
      if (taskFilter === 'TODAY') {
        return task.dueDateEpoch && isSameDay(new Date(task.dueDateEpoch), today);
      }
      if (taskFilter === 'PENDING') return !task.isCompleted;
      if (taskFilter === 'COMPLETED') return task.isCompleted;
      if (taskFilter === 'HIGH') return (task.priority || task.props?.priority) === 'HIGH';
      return true;
    });
  }, [tasks, taskFilter]);

  const taskMetrics = useMemo(() => {
    const today = new Date();
    const total = tasks.length;
    const completed = tasks.filter(t => t.isCompleted).length;
    const todayCount = tasks.filter(t => t.dueDateEpoch && isSameDay(new Date(t.dueDateEpoch), today) && !t.isCompleted).length;
    const highCount = tasks.filter(t => (t.priority || t.props?.priority) === 'HIGH' && !t.isCompleted).length;
    const pendingCount = total - completed;
    return { total, completed, todayCount, highCount, pendingCount };
  }, [tasks]);

  const handleOpenAddTask = () => {
    setEditingTaskId(null);
    setTaskTitle('');
    setTaskDesc('');
    setTaskPriority('MED');
    const todayDue = new Date();
    todayDue.setHours(18, 0, 0, 0);
    setTaskDueEpoch(todayDue.getTime());
    setTaskAssigneeId('');
    setTaskSubtasks([]);
    setNewSubtaskInput('');
    setTaskRecurrence('NONE');
    setIsTaskModalVisible(true);
  };

  const handleOpenEditTask = (task: any) => {
    setEditingTaskId(task.id);
    setTaskTitle(task.title || '');
    setTaskDesc(task.props?.description || '');
    setTaskPriority((task.props?.priority?.toUpperCase() as any) || 'MED');
    setTaskDueEpoch(task.dueDateEpoch || null);
    setTaskAssigneeId(task.props?.assignedToUserId || '');
    setTaskSubtasks(task.subtasks || task.props?.subtasks || []);
    setNewSubtaskInput('');
    setTaskRecurrence(task.recurrence || task.props?.recurrence || 'NONE');
    setIsTaskModalVisible(true);
  };

  const handleAddSubtaskToModal = () => {
    if (!newSubtaskInput.trim()) return;
    const item: SubtaskItem = {
      id: `sub-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title: newSubtaskInput.trim(),
      isCompleted: false,
    };
    setTaskSubtasks(prev => [...prev, item]);
    setNewSubtaskInput('');
  };

  const handleRemoveSubtaskFromModal = (id: string) => {
    setTaskSubtasks(prev => prev.filter(s => s.id !== id));
  };

  const handleToggleSubtaskInList = async (taskId: string, subtaskId: string) => {
    try {
      if (typeof services.organizer.toggleSubtask === 'function') {
        await services.organizer.toggleSubtask(taskId, subtaskId);
        await loadData();
      }
    } catch (e: any) {
      console.warn('Toggle subtask error:', e.message);
    }
  };

  const handleSaveTask = async () => {
    if (!taskTitle.trim()) {
      Alert.alert(lang === 'bn' ? 'শিরোনাম প্রয়োজন' : 'Title Required', lang === 'bn' ? 'কাজের নাম লিখুন।' : 'Please enter a task title.');
      return;
    }
    try {
      if (editingTaskId) {
        await services.organizer.updateTask(editingTaskId, {
          title: taskTitle.trim(),
          description: taskDesc.trim() || undefined,
          dueDateEpoch: taskDueEpoch || undefined,
          assignedToUserId: taskAssigneeId || undefined,
          priority: taskPriority,
          subtasks: taskSubtasks,
          recurrence: taskRecurrence,
        });
      } else {
        await services.organizer.createTask(
          taskTitle.trim(),
          taskDueEpoch || undefined,
          taskDesc.trim() || undefined,
          taskAssigneeId || undefined,
          taskPriority,
          taskSubtasks,
          taskRecurrence
        );
      }
      setIsTaskModalVisible(false);
      await loadData();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleToggleTask = async (id: string) => {
    try {
      await services.organizer.toggleTask(id);
      await loadData();
    } catch (e: any) {
      console.warn('Toggle task error:', e.message);
    }
  };

  const handleDeleteTask = (id: string) => {
    Alert.alert(t.common.delete, lang === 'bn' ? 'কাজটি মুছে ফেলতে চান?' : 'Delete this task?', [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: async () => {
          try {
            await services.organizer.deleteTask(id);
            await loadData();
          } catch (e: any) {
            Alert.alert('Error', e.message);
          }
        },
      },
    ]);
  };

  // ---------------------------------------------------------------------------
  // Shopping Handlers
  // ---------------------------------------------------------------------------
  const currentShoppingList = useMemo(() => {
    return shoppingLists.find(l => l.id === activeShoppingListId) || shoppingLists[0] || null;
  }, [shoppingLists, activeShoppingListId]);

  const shoppingMetrics = useMemo(() => {
    if (!currentShoppingList) return { total: 0, checked: 0, estimatedTotal: 0, budget: 0 };
    const items = currentShoppingList.items || [];
    const total = items.length;
    const checked = items.filter((i: any) => i.isChecked).length;
    const estimatedTotal = items.reduce((acc: number, cur: any) => acc + (cur.price || 0), 0);
    const budget = currentShoppingList.props?.budget || currentShoppingList.budget || 0;
    return { total, checked, estimatedTotal, budget };
  }, [currentShoppingList]);

  const handleCreateShoppingList = async () => {
    if (!newShoppingListTitle.trim()) {
      Alert.alert(lang === 'bn' ? 'নাম প্রয়োজন' : 'Title Required', lang === 'bn' ? 'বাজারের তালিকার নাম দিন।' : 'Please enter a list name.');
      return;
    }
    try {
      const budgetNum = parseFloat(newShoppingListBudget) || undefined;
      const created = await services.organizer.createShoppingList(newShoppingListTitle.trim(), budgetNum);
      setNewShoppingListTitle('');
      setNewShoppingListBudget('');
      setIsShoppingListModalVisible(false);
      setActiveShoppingListId(created.id);
      await loadData();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleOpenAddShopItem = () => {
    if (!currentShoppingList) return;
    setShopItemName('');
    setShopItemQty('1');
    setShopItemPrice('');
    setShopItemCategory('Produce');
    setIsAddShoppingItemModalVisible(true);
  };

  const handleSaveShopItem = async () => {
    if (!currentShoppingList || !shopItemName.trim()) return;
    try {
      const priceNum = parseFloat(shopItemPrice) || undefined;
      await services.organizer.addShoppingItem(
        currentShoppingList.id,
        shopItemName.trim(),
        shopItemQty.trim() || '1',
        priceNum,
        shopItemCategory
      );
      setIsAddShoppingItemModalVisible(false);
      await loadData();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleQuickAddShopItem = async (name: string, category: string) => {
    if (!currentShoppingList) return;
    try {
      await services.organizer.addShoppingItem(currentShoppingList.id, name, '1', undefined, category);
      await loadData();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleToggleShoppingItem = async (itemId: string) => {
    if (!currentShoppingList) return;
    try {
      await services.organizer.toggleShoppingItem(currentShoppingList.id, itemId);
      await loadData();
    } catch (e: any) {
      console.warn('Toggle shop item error:', e.message);
    }
  };

  const handleRemoveShoppingItem = async (itemId: string) => {
    if (!currentShoppingList) return;
    try {
      await services.organizer.removeShoppingItem(currentShoppingList.id, itemId);
      await loadData();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleClearCompletedShopItems = async () => {
    if (!currentShoppingList) return;
    try {
      await services.organizer.clearCompletedShoppingItems(currentShoppingList.id);
      await loadData();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleDeleteShoppingList = (id: string) => {
    Alert.alert(t.common.delete, lang === 'bn' ? 'তালিকাটি মুছে ফেলতে চান?' : 'Delete this shopping list and all items?', [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: async () => {
          try {
            await services.organizer.deleteShoppingList(id);
            setActiveShoppingListId(null);
            await loadData();
          } catch (e: any) {
            Alert.alert('Error', e.message);
          }
        },
      },
    ]);
  };

  // ---------------------------------------------------------------------------
  // Notes Handlers
  // ---------------------------------------------------------------------------
  const filteredNotes = useMemo(() => {
    let result = [...notes];
    if (noteSearchQuery.trim()) {
      const q = noteSearchQuery.toLowerCase();
      result = result.filter(n => (n.title || '').toLowerCase().includes(q) || (n.body || '').toLowerCase().includes(q));
    }
    result.sort((a, b) => {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      return b.updatedAt - a.updatedAt;
    });
    return result;
  }, [notes, noteSearchQuery]);

  const handleOpenAddNote = () => {
    setEditingNoteId(null);
    setNoteTitle('');
    setNoteBody('');
    setNoteAttachment(null);
    setIsNoteModalVisible(true);
  };

  const handleOpenEditNote = (n: any) => {
    setEditingNoteId(n.id);
    setNoteTitle(n.title || '');
    setNoteBody(n.body || '');
    if (n.attachmentUri) {
      setNoteAttachment({
        uri: n.attachmentUri,
        fileName: n.attachmentName || 'Attachment',
        fileSize: n.attachmentSize || 0,
        mimeType: '*/*',
      });
    } else {
      setNoteAttachment(null);
    }
    setIsNoteModalVisible(true);
  };

  const handlePickNoteAttachment = async () => {
    try {
      if (NativeModules.NativeStorageModule?.pickFile) {
        const res = await NativeModules.NativeStorageModule.pickFile('*/*');
        if (res?.uri) {
          setNoteAttachment(res);
        }
      }
    } catch (e: any) {
      if (e?.message !== 'CANCELLED') {
        Alert.alert('Attachment', e.message || 'Could not pick file');
      }
    }
  };

  const handleOpenAttachment = (uri: string) => {
    if (NativeModules.NativeStorageModule?.openFile) {
      NativeModules.NativeStorageModule.openFile(uri, '*/*').catch(() => {
        Alert.alert('Cannot Open', 'No application found to view this attachment.');
      });
    } else {
      Alert.alert('Attachment', uri);
    }
  };

  const handleSaveNote = async () => {
    if (!noteTitle.trim()) {
      Alert.alert(lang === 'bn' ? 'শিরোনাম প্রয়োজন' : 'Title Required', lang === 'bn' ? 'নোটের শিরোনাম লিখুন।' : 'Please enter a note title.');
      return;
    }
    try {
      const att = noteAttachment
        ? { uri: noteAttachment.uri, name: noteAttachment.fileName, size: noteAttachment.fileSize }
        : undefined;

      if (editingNoteId) {
        await services.organizer.updateNote(editingNoteId, noteTitle.trim(), noteBody.trim(), [], att);
      } else {
        await services.organizer.createNote(noteTitle.trim(), noteBody.trim(), [], att);
      }
      setIsNoteModalVisible(false);
      await loadData();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleTogglePinNote = async (id: string) => {
    try {
      await services.organizer.togglePinNote(id);
      await loadData();
    } catch (e: any) {
      console.warn('Pin note error:', e.message);
    }
  };

  const handleDeleteNote = (id: string) => {
    Alert.alert(t.common.delete, lang === 'bn' ? 'নোটটি মুছে ফেলতে চান?' : 'Delete this note?', [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: async () => {
          try {
            await services.organizer.deleteNote(id);
            await loadData();
          } catch (e: any) {
            Alert.alert('Error', e.message);
          }
        },
      },
    ]);
  };

  // ---------------------------------------------------------------------------
  // Render Tab Selector (Segmented Apple-Style Pills)
  // ---------------------------------------------------------------------------
  const renderTabSelector = () => (
    <View style={[styles.tabBarContainer, { backgroundColor: colors.surface }]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabScrollTrack}>
        {[
          { id: 'HUB', label: lang === 'bn' ? 'ড্যাশবোর্ড' : 'Overview' },
          { id: 'CALENDAR', label: lang === 'bn' ? 'ক্যালেন্ডার' : 'Calendar' },
          { id: 'TASKS', label: lang === 'bn' ? 'পারিবারিক কাজ' : 'Tasks & Chores' },
          { id: 'SHOPPING', label: lang === 'bn' ? 'বাজারের তালিকা' : 'Shopping' },
          { id: 'NOTES', label: lang === 'bn' ? 'নোট ও নথি' : 'Notes' },
        ].map(item => {
          const isActive = tab === item.id;
          return (
            <TouchableOpacity
              key={item.id}
              style={[
                styles.tabPillBtn,
                isActive && { backgroundColor: colors.primary + '18', borderColor: colors.primary, borderWidth: 1 },
              ]}
              onPress={() => setTab(item.id as OrganizerTab)}
            >
              <Text
                style={[
                  styles.tabPillText,
                  { color: isActive ? colors.primary : colors.outline },
                  isActive && { fontWeight: '800' },
                ]}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );

  return (
    <View style={[styles.root, { backgroundColor: 'transparent' }]}>
      {renderTabSelector()}

      {/* ===================================================================== */}
      {/* 1. HUB: UNIFIED FAMILY DASHBOARD */}
      {/* ===================================================================== */}
      {tab === 'HUB' ? (
        <ScrollView style={styles.contentScroll} showsVerticalScrollIndicator={false}>
          {/* Hero Greeting & Summary with Seasonal Theme Accent */}
          <View
            style={[
              styles.hubGreetingCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.outlineVariant || (colors.primary + '35'),
                borderWidth: 1.5,
                borderTopColor: colors.primary,
                borderTopWidth: 3.5,
                borderRadius: colors.cardRadius || 18,
              },
            ]}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View>
                <Text style={[styles.hubDateText, { color: colors.primary }]}>
                  {new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}
                </Text>
                <Text style={[styles.hubTitleText, { color: colors.onSurface }]}>
                  {lang === 'bn' ? 'পারিবারিক ড্যাশবোর্ড' : 'Family Daily Hub'}
                </Text>
              </View>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 12,
                  backgroundColor: colors.badgeBg || colors.primaryContainer || (colors.primary + '20'),
                  borderColor: colors.badgeBorder || (colors.primary + '40'),
                  borderWidth: 1,
                }}
              >
                <Text style={{ fontSize: 13, color: colors.badgeText || colors.primary }}>
                  {colors.seasonalSymbol || '❄️'} {colors.seasonalFruitSymbol || ''} {colors.seasonalFlowerSymbol || ''}
                </Text>
              </View>
            </View>

            <View style={styles.hubStatsRow}>
              <View style={[styles.hubStatChip, { backgroundColor: colors.primary + '14' }]}>
                <Text style={[styles.hubStatNum, { color: colors.primary }]}>{taskMetrics.todayCount}</Text>
                <Text style={[styles.hubStatLabel, { color: colors.outline }]}>{lang === 'bn' ? 'আজকের কাজ' : 'Due Today'}</Text>
              </View>
              <View style={[styles.hubStatChip, { backgroundColor: '#E11D4814' }]}>
                <Text style={[styles.hubStatNum, { color: '#E11D48' }]}>{selectedDayEvents.length}</Text>
                <Text style={[styles.hubStatLabel, { color: colors.outline }]}>{lang === 'bn' ? 'আজকের ইভেন্ট' : 'Events'}</Text>
              </View>
              <View style={[styles.hubStatChip, { backgroundColor: '#D9770614' }]}>
                <Text style={[styles.hubStatNum, { color: '#D97706' }]}>{shoppingMetrics.total - shoppingMetrics.checked}</Text>
                <Text style={[styles.hubStatLabel, { color: colors.outline }]}>{lang === 'bn' ? 'বাজার বাকি' : 'To Buy'}</Text>
              </View>
            </View>
          </View>

          {/* Today's Schedule Card */}
          <View style={[styles.cardSection, { backgroundColor: colors.surface, borderColor: colors.surfaceVariant, borderRadius: colors.cardRadius || 18 }]}>
            <View style={styles.cardSectionHeader}>
              <View>
                <Text style={[styles.cardSectionTitle, { color: colors.onSurface }]}>
                  {lang === 'bn' ? 'আজকের সূচি' : "Today's Schedule"}
                </Text>
                <Text style={[styles.cardSectionSubtitle, { color: colors.outline }]}>
                  {selectedDayEvents.length} {lang === 'bn' ? 'ইভেন্ট নির্ধারিত' : 'events scheduled today'}
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.smallActionBtn, { backgroundColor: colors.primary }]}
                onPress={() => handleOpenAddEvent()}
              >
                <Text style={[styles.smallActionBtnText, { color: colors.onPrimary }]}>+ Add</Text>
              </TouchableOpacity>
            </View>

            {selectedDayEvents.length > 0 ? (
              selectedDayEvents.map(ev => {
                const accentColor = getCategoryColor(ev.type);
                return (
                  <View key={ev.id} style={[styles.timelineItem, { borderLeftColor: accentColor }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.timelineTitle, { color: colors.onSurface }]}>{ev.title}</Text>
                      <Text style={[styles.timelineTime, { color: colors.outline }]}>
                        {formatTime(ev.startTimeEpoch)} - {formatTime(ev.endTimeEpoch)} • {getCategoryName(ev.type)}
                      </Text>
                      {ev.props?.description ? (
                        <Text style={[styles.timelineDesc, { color: colors.outline }]} numberOfLines={1}>
                          {ev.props.description}
                        </Text>
                      ) : null}
                    </View>
                    <TouchableOpacity onPress={() => handleOpenEditEvent(ev)} style={styles.actionIconBtn}>
                      <Text style={[styles.actionIconText, { color: colors.outline }]}>Edit</Text>
                    </TouchableOpacity>
                  </View>
                );
              })
            ) : (
              <Text style={[styles.cardEmptyPlaceholder, { color: colors.outline }]}>
                {lang === 'bn' ? 'আজকের কোনো ইভেন্ট নেই।' : 'No events scheduled for today.'}
              </Text>
            )}
          </View>

          {/* High Priority Tasks Card */}
          <View style={[styles.cardSection, { backgroundColor: colors.surface, borderColor: colors.surfaceVariant, borderRadius: colors.cardRadius || 18 }]}>
            <View style={styles.cardSectionHeader}>
              <View>
                <Text style={[styles.cardSectionTitle, { color: colors.onSurface }]}>
                  {lang === 'bn' ? 'জরুরি পারিবারিক কাজ' : 'Priority Tasks'}
                </Text>
                <Text style={[styles.cardSectionSubtitle, { color: colors.outline }]}>
                  {taskMetrics.pendingCount} {lang === 'bn' ? 'কাজ বাকি' : 'tasks pending'}
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.smallActionBtn, { backgroundColor: colors.primary }]}
                onPress={handleOpenAddTask}
              >
                <Text style={[styles.smallActionBtnText, { color: colors.onPrimary }]}>+ Task</Text>
              </TouchableOpacity>
            </View>

            {tasks.filter(t => !t.isCompleted).slice(0, 4).length > 0 ? (
              tasks.filter(t => !t.isCompleted).slice(0, 4).map(tItem => {
                const priorityColor = (tItem.priority || tItem.props?.priority) === 'HIGH' ? '#DC2626' : (tItem.priority || tItem.props?.priority) === 'LOW' ? '#16A34A' : '#D97706';
                return (
                  <View key={tItem.id} style={styles.hubTaskRow}>
                    <TouchableOpacity
                      style={[styles.checkboxHollow, { borderColor: colors.primary }]}
                      onPress={() => handleToggleTask(tItem.id)}
                    />
                    <View style={{ flex: 1, paddingHorizontal: 10 }}>
                      <Text style={[styles.hubTaskTitle, { color: colors.onSurface }]} numberOfLines={1}>
                        {tItem.title}
                      </Text>
                      <View style={styles.metaRow}>
                        <View style={[styles.miniBadge, { backgroundColor: priorityColor + '18' }]}>
                          <Text style={[styles.miniBadgeText, { color: priorityColor }]}>
                            {tItem.priority || tItem.props?.priority || 'MED'}
                          </Text>
                        </View>
                        {tItem.dueDateEpoch ? (
                          <Text style={[styles.miniDueText, { color: colors.outline }]}>
                            Due {formatDateLabel(tItem.dueDateEpoch)}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  </View>
                );
              })
            ) : (
              <Text style={[styles.cardEmptyPlaceholder, { color: colors.outline }]}>
                {lang === 'bn' ? 'কোনো জরুরি কাজ বাকি নেই!' : 'All caught up on priority tasks!'}
              </Text>
            )}
          </View>

          {/* Active Shopping List Preview Card */}
          {currentShoppingList ? (
            <View style={[styles.cardSection, { backgroundColor: colors.surface, borderColor: colors.surfaceVariant, borderRadius: colors.cardRadius || 18 }]}>
              <View style={styles.cardSectionHeader}>
                <View>
                  <Text style={[styles.cardSectionTitle, { color: colors.onSurface }]}>
                    {currentShoppingList.title}
                  </Text>
                  <Text style={[styles.cardSectionSubtitle, { color: colors.outline }]}>
                    {shoppingMetrics.checked} of {shoppingMetrics.total} {lang === 'bn' ? 'কেনা সম্পন্ন' : 'items checked'}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[styles.smallActionBtn, { backgroundColor: colors.surfaceVariant }]}
                  onPress={() => setTab('SHOPPING')}
                >
                  <Text style={[styles.smallActionBtnText, { color: colors.primary }]}>View List</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.hubShopItemsContainer}>
                {(currentShoppingList.items || []).slice(0, 3).map((sItem: any) => (
                  <TouchableOpacity
                    key={sItem.id}
                    style={styles.hubShopItemRow}
                    onPress={() => handleToggleShoppingItem(sItem.id)}
                  >
                    <View style={[styles.checkboxHollow, sItem.isChecked ? { backgroundColor: colors.primary, borderColor: colors.primary } : null]} />
                    <Text
                      style={[
                        styles.hubShopItemText,
                        { color: colors.onSurface },
                        sItem.isChecked ? styles.strikethroughText : null,
                      ]}
                      numberOfLines={1}
                    >
                      {sItem.name} {sItem.quantity !== '1' ? `(x${sItem.quantity})` : ''}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : null}

          <View style={{ height: 40 }} />
        </ScrollView>
      ) : null}

      {/* ===================================================================== */}
      {/* 2. CALENDAR & AGENDA VIEW */}
      {/* ===================================================================== */}
      {tab === 'CALENDAR' ? (
        <ScrollView style={styles.contentScroll} showsVerticalScrollIndicator={false}>
          {/* Calendar Card Container */}
          <View style={[styles.calendarContainerCard, { backgroundColor: colors.surface, borderColor: colors.surfaceVariant }]}>
            {/* Month & Year Navigation Row */}
            <View style={styles.calendarNavRow}>
              <TouchableOpacity onPress={handlePrevMonth} style={styles.calNavArrow}>
                <Text style={[styles.navArrowSymbol, { color: colors.primary }]}>‹</Text>
              </TouchableOpacity>
              <View style={styles.calMonthTitleWrap}>
                <Text style={[styles.calMonthTitleText, { color: colors.onSurface }]}>
                  {MONTH_NAMES[currentMonth.getMonth()]} {currentMonth.getFullYear()}
                </Text>
              </View>
              <TouchableOpacity onPress={handleNextMonth} style={styles.calNavArrow}>
                <Text style={[styles.navArrowSymbol, { color: colors.primary }]}>›</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleGoToday}
                style={[styles.todayJumpBtn, { backgroundColor: colors.primary + '18' }]}
              >
                <Text style={[styles.todayJumpText, { color: colors.primary }]}>Today</Text>
              </TouchableOpacity>
            </View>

            {/* Weekday Labels Header */}
            <View style={styles.weekdayLabelsRow}>
              {WEEKDAYS.map((wd, i) => (
                <View key={wd} style={styles.weekdayCol}>
                  <Text style={[styles.weekdayLabelText, { color: i === 0 || i === 6 ? '#DC2626' : colors.outline }]}>
                    {wd.slice(0, 1)}
                  </Text>
                </View>
              ))}
            </View>

            {/* Strict 7-Day Rows Grid (Zero FlexWrap bug) */}
            <View style={styles.calendarGrid}>
              {calendarWeeks.map((week, wIdx) => (
                <View key={wIdx} style={styles.calendarWeekRow}>
                  {week.map((cell, cIdx) => {
                    const isSelected = cell.isSelected;
                    const isToday = cell.isToday;
                    return (
                      <TouchableOpacity
                        key={cIdx}
                        style={[
                          styles.calCell,
                          isSelected && { backgroundColor: colors.primary, borderRadius: 10 },
                          isToday && !isSelected && { borderWidth: 1.5, borderColor: colors.primary, borderRadius: 10 },
                        ]}
                        onPress={() => setSelectedDate(cell.date)}
                      >
                        <Text
                          style={[
                            styles.calCellText,
                            {
                              color: isSelected
                                ? colors.onPrimary
                                : cell.isCurrentMonth
                                ? colors.onSurface
                                : colors.outline + '44',
                              fontWeight: isSelected || isToday ? '800' : '500',
                            },
                          ]}
                        >
                          {cell.dayNumber}
                        </Text>
                        {cell.events.length > 0 ? (
                          <View style={styles.cellDotsRow}>
                            {cell.events.slice(0, 3).map((e, dotIdx) => (
                              <View
                                key={dotIdx}
                                style={[
                                  styles.cellDot,
                                  { backgroundColor: isSelected ? colors.onPrimary : getCategoryColor(e.type) },
                                ]}
                              />
                            ))}
                          </View>
                        ) : null}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
            </View>
          </View>

          {/* Quick Schedule Presets */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.quickPresetStrip}>
            {[
              { type: CalendarEventType.FAMILY_GATHERING, label: lang === 'bn' ? 'পারিবারিক আড্ডা' : 'Family Dinner' },
              { type: CalendarEventType.BIRTHDAY, label: lang === 'bn' ? 'জন্মদিন' : 'Birthday' },
              { type: CalendarEventType.MEDICAL_APPOINTMENT, label: lang === 'bn' ? 'ডাক্তার' : 'Doctor' },
              { type: CalendarEventType.ANNIVERSARY, label: lang === 'bn' ? 'বিবাহবার্ষিকী' : 'Anniversary' },
            ].map(p => (
              <TouchableOpacity
                key={p.type}
                style={[styles.presetStripChip, { backgroundColor: colors.surface, borderColor: colors.surfaceVariant }]}
                onPress={() => handleOpenAddEvent(p.type)}
              >
                <View style={[styles.presetDot, { backgroundColor: getCategoryColor(p.type) }]} />
                <Text style={[styles.presetStripText, { color: colors.onSurface }]}>{p.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {/* Events Section & Agenda Toggle */}
          <View style={styles.agendaHeaderRow}>
            <View>
              <Text style={[styles.agendaHeaderTitle, { color: colors.onSurface }]}>
                {calendarMode === 'MONTH'
                  ? selectedDate.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })
                  : lang === 'bn' ? 'আসন্ন সকল ইভেন্ট' : 'Upcoming Agenda'}
              </Text>
              <Text style={[styles.agendaHeaderSub, { color: colors.outline }]}>
                {calendarMode === 'MONTH'
                  ? `${selectedDayEvents.length} events scheduled`
                  : `${upcomingAgendaEvents.length} total upcoming`}
              </Text>
            </View>

            <View style={styles.agendaHeaderActions}>
              <TouchableOpacity
                style={[styles.agendaModeToggle, { backgroundColor: colors.surfaceVariant }]}
                onPress={() => setCalendarMode(prev => (prev === 'MONTH' ? 'AGENDA' : 'MONTH'))}
              >
                <Text style={[styles.agendaModeToggleText, { color: colors.primary }]}>
                  {calendarMode === 'MONTH' ? 'Full Agenda' : 'Selected Day'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.smallActionBtn, { backgroundColor: colors.primary }]}
                onPress={() => handleOpenAddEvent()}
              >
                <Text style={[styles.smallActionBtnText, { color: colors.onPrimary }]}>+ Add</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Event Cards List */}
          {(calendarMode === 'MONTH' ? selectedDayEvents : upcomingAgendaEvents).length > 0 ? (
            (calendarMode === 'MONTH' ? selectedDayEvents : upcomingAgendaEvents).map(ev => {
              const accentColor = getCategoryColor(ev.type);
              return (
                <View
                  key={ev.id}
                  style={[styles.eventDetailCard, { backgroundColor: colors.surface, borderColor: colors.surfaceVariant }]}
                >
                  <View style={[styles.eventAccentBar, { backgroundColor: accentColor }]} />
                  <View style={{ flex: 1, paddingLeft: 12 }}>
                    <Text style={[styles.eventTitleText, { color: colors.onSurface }]}>{ev.title}</Text>
                    <Text style={[styles.eventTimeText, { color: colors.primary }]}>
                      {formatDateLabel(ev.startTimeEpoch)} • {formatTime(ev.startTimeEpoch)} - {formatTime(ev.endTimeEpoch)}
                    </Text>
                    <View style={styles.categoryPillRow}>
                      <View style={[styles.categoryMiniPill, { backgroundColor: accentColor + '18' }]}>
                        <Text style={[styles.categoryMiniPillText, { color: accentColor }]}>
                          {getCategoryName(ev.type)}
                        </Text>
                      </View>
                      {ev.props?.description ? (
                        <Text style={[styles.eventDescriptionText, { color: colors.outline }]} numberOfLines={1}>
                          {ev.props.description}
                        </Text>
                      ) : null}
                    </View>
                  </View>

                  <View style={styles.cardActionsCol}>
                    <TouchableOpacity onPress={() => handleOpenEditEvent(ev)} style={styles.textActionBtn}>
                      <Text style={[styles.textActionBtnLabel, { color: colors.primary }]}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => handleDeleteEvent(ev.id)} style={styles.textActionBtn}>
                      <Text style={[styles.textActionBtnLabel, { color: '#DC2626' }]}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          ) : (
            <View style={[styles.emptyCardContainer, { backgroundColor: colors.surface, borderColor: colors.surfaceVariant }]}>
              <Text style={[styles.emptyCardTitle, { color: colors.onSurface }]}>No events found</Text>
              <Text style={[styles.emptyCardBody, { color: colors.outline }]}>
                Tap "+ Add" above to schedule birthdays, appointments, or dinners.
              </Text>
            </View>
          )}

          <View style={{ height: 40 }} />
        </ScrollView>
      ) : null}

      {/* ===================================================================== */}
      {/* 3. TASKS & CHORES VIEW */}
      {/* ===================================================================== */}
      {tab === 'TASKS' ? (
        <View style={styles.tabContentContainer}>
          {/* Apple Reminders-Style Summary Grid */}
          <View style={styles.remindersMetricGrid}>
            <TouchableOpacity
              style={[
                styles.reminderMetricTile,
                { backgroundColor: colors.surface, borderColor: colors.surfaceVariant },
                taskFilter === 'TODAY' && { borderColor: colors.primary, borderWidth: 1.5 },
              ]}
              onPress={() => setTaskFilter('TODAY')}
            >
              <Text style={[styles.reminderMetricNum, { color: colors.primary }]}>{taskMetrics.todayCount}</Text>
              <Text style={[styles.reminderMetricLabel, { color: colors.outline }]}>Today</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.reminderMetricTile,
                { backgroundColor: colors.surface, borderColor: colors.surfaceVariant },
                taskFilter === 'HIGH' && { borderColor: '#DC2626', borderWidth: 1.5 },
              ]}
              onPress={() => setTaskFilter('HIGH')}
            >
              <Text style={[styles.reminderMetricNum, { color: '#DC2626' }]}>{taskMetrics.highCount}</Text>
              <Text style={[styles.reminderMetricLabel, { color: colors.outline }]}>Flagged</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.reminderMetricTile,
                { backgroundColor: colors.surface, borderColor: colors.surfaceVariant },
                taskFilter === 'PENDING' && { borderColor: '#D97706', borderWidth: 1.5 },
              ]}
              onPress={() => setTaskFilter('PENDING')}
            >
              <Text style={[styles.reminderMetricNum, { color: '#D97706' }]}>{taskMetrics.pendingCount}</Text>
              <Text style={[styles.reminderMetricLabel, { color: colors.outline }]}>Pending</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.reminderMetricTile,
                { backgroundColor: colors.surface, borderColor: colors.surfaceVariant },
                taskFilter === 'ALL' && { borderColor: colors.primary, borderWidth: 1.5 },
              ]}
              onPress={() => setTaskFilter('ALL')}
            >
              <Text style={[styles.reminderMetricNum, { color: colors.onSurface }]}>{taskMetrics.total}</Text>
              <Text style={[styles.reminderMetricLabel, { color: colors.outline }]}>All Tasks</Text>
            </TouchableOpacity>
          </View>

          {/* Action Row */}
          <View style={styles.taskActionBar}>
            <Text style={[styles.taskSectionHeading, { color: colors.onSurface }]}>
              {taskFilter === 'TODAY' ? "Today's Tasks" : taskFilter === 'HIGH' ? 'Flagged / High Priority' : taskFilter === 'COMPLETED' ? 'Completed Tasks' : 'Family Chores & Tasks'}
            </Text>
            <TouchableOpacity
              style={[styles.smallActionBtn, { backgroundColor: colors.primary }]}
              onPress={handleOpenAddTask}
            >
              <Text style={[styles.smallActionBtnText, { color: colors.onPrimary }]}>+ New Task</Text>
            </TouchableOpacity>
          </View>

          {/* Task Items List */}
          <FlatList
            data={filteredTasks}
            keyExtractor={item => item.id}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 60 }}
            renderItem={({ item }) => {
              const priority = (item.priority || item.props?.priority || 'MED').toUpperCase();
              const priorityColor = priority === 'HIGH' ? '#DC2626' : priority === 'LOW' ? '#16A34A' : '#D97706';
              const isOverdue = !item.isCompleted && item.dueDateEpoch && item.dueDateEpoch < Date.now();
              const subtasks: SubtaskItem[] = item.subtasks || item.props?.subtasks || [];
              const subtasksDone = subtasks.filter(s => s.isCompleted).length;

              let assigneeName = '';
              if (item.props?.assignedToUserId) {
                const member = familyMembers.find(m => m.id === item.props.assignedToUserId);
                assigneeName = member?.fullName || member?.familyNickname || 'Member';
              }

              return (
                <View
                  style={[
                    styles.taskRowCard,
                    { backgroundColor: colors.surface, borderColor: colors.surfaceVariant },
                  ]}
                >
                  <TouchableOpacity
                    style={[
                      styles.taskCheckbox,
                      item.isCompleted ? { backgroundColor: colors.primary, borderColor: colors.primary } : null,
                    ]}
                    onPress={() => handleToggleTask(item.id)}
                  >
                    {item.isCompleted ? <Text style={styles.taskCheckMark}>✓</Text> : null}
                  </TouchableOpacity>

                  <View style={{ flex: 1, paddingLeft: 12 }}>
                    <TouchableOpacity onPress={() => handleOpenEditTask(item)}>
                      <Text
                        style={[
                          styles.taskTitleHeadline,
                          { color: colors.onSurface },
                          item.isCompleted && styles.strikethroughText,
                        ]}
                      >
                        {item.title}
                      </Text>

                      {item.props?.description ? (
                        <Text style={[styles.taskDescSnippet, { color: colors.outline }]} numberOfLines={2}>
                          {item.props.description}
                        </Text>
                      ) : null}
                    </TouchableOpacity>

                    {/* Metadata Badges */}
                    <View style={styles.taskMetaBadgeRow}>
                      <View style={[styles.priorityBadgePill, { backgroundColor: priorityColor + '18' }]}>
                        <View style={[styles.priorityBadgeDot, { backgroundColor: priorityColor }]} />
                        <Text style={[styles.priorityBadgeLabel, { color: priorityColor }]}>{priority}</Text>
                      </View>

                      {item.dueDateEpoch ? (
                        <Text style={[styles.taskDueDateBadge, { color: isOverdue ? '#DC2626' : colors.outline }]}>
                          {isOverdue ? 'Overdue • ' : 'Due '}{formatDateLabel(item.dueDateEpoch)}
                        </Text>
                      ) : null}

                      {assigneeName ? (
                        <View style={[styles.assigneePill, { backgroundColor: colors.primary + '14' }]}>
                          <Text style={[styles.assigneePillText, { color: colors.primary }]}>{assigneeName}</Text>
                        </View>
                      ) : null}
                    </View>

                    {/* Subtasks Progress & Checkboxes */}
                    {subtasks.length > 0 ? (
                      <View style={[styles.subtasksContainer, { borderTopColor: colors.surfaceVariant }]}>
                        <Text style={[styles.subtasksProgressHeader, { color: colors.outline }]}>
                          Subtasks ({subtasksDone}/{subtasks.length})
                        </Text>
                        {subtasks.map(s => (
                          <TouchableOpacity
                            key={s.id}
                            style={styles.subtaskItemRow}
                            onPress={() => handleToggleSubtaskInList(item.id, s.id)}
                          >
                            <View
                              style={[
                                styles.subtaskCheckbox,
                                s.isCompleted ? { backgroundColor: colors.primary, borderColor: colors.primary } : null,
                              ]}
                            >
                              {s.isCompleted ? <Text style={{ color: '#fff', fontSize: 9, fontWeight: 'bold' }}>✓</Text> : null}
                            </View>
                            <Text
                              style={[
                                styles.subtaskItemTitle,
                                { color: colors.onSurface },
                                s.isCompleted ? styles.strikethroughText : null,
                              ]}
                            >
                              {s.title}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    ) : null}
                  </View>

                  <View style={styles.cardActionsCol}>
                    <TouchableOpacity onPress={() => handleOpenEditTask(item)} style={styles.textActionBtn}>
                      <Text style={[styles.textActionBtnLabel, { color: colors.primary }]}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => handleDeleteTask(item.id)} style={styles.textActionBtn}>
                      <Text style={[styles.textActionBtnLabel, { color: '#DC2626' }]}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            }}
            ListEmptyComponent={
              <View style={[styles.emptyCardContainer, { backgroundColor: colors.surface, borderColor: colors.surfaceVariant }]}>
                <Text style={[styles.emptyCardTitle, { color: colors.onSurface }]}>No tasks in this view</Text>
                <Text style={[styles.emptyCardBody, { color: colors.outline }]}>
                  Tap "+ New Task" to assign household chores or errands.
                </Text>
              </View>
            }
          />
        </View>
      ) : null}

      {/* ===================================================================== */}
      {/* 4. SHOPPING & SUPPLIES VIEW */}
      {/* ===================================================================== */}
      {tab === 'SHOPPING' ? (
        <View style={styles.tabContentContainer}>
          {/* Multiple Lists Horizontal Switcher */}
          <View style={styles.shoppingListStrip}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
              {shoppingLists.map(sList => {
                const isActive = (currentShoppingList?.id === sList.id);
                return (
                  <TouchableOpacity
                    key={sList.id}
                    style={[
                      styles.shoppingListTab,
                      { backgroundColor: colors.surface, borderColor: colors.surfaceVariant },
                      isActive && { borderColor: colors.primary, borderWidth: 1.5, backgroundColor: colors.primary + '10' },
                    ]}
                    onPress={() => setActiveShoppingListId(sList.id)}
                  >
                    <Text
                      style={[
                        styles.shoppingListTabText,
                        { color: isActive ? colors.primary : colors.onSurface },
                        isActive && { fontWeight: '800' },
                      ]}
                    >
                      {sList.title}
                    </Text>
                  </TouchableOpacity>
                );
              })}

              <TouchableOpacity
                style={[styles.shoppingListAddTab, { backgroundColor: colors.surfaceVariant }]}
                onPress={() => {
                  setNewShoppingListTitle('');
                  setNewShoppingListBudget('');
                  setIsShoppingListModalVisible(true);
                }}
              >
                <Text style={[styles.shoppingListAddTabText, { color: colors.primary }]}>+ New List</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>

          {currentShoppingList ? (
            <View style={{ flex: 1 }}>
              {/* List Summary & Progress Header */}
              <View style={[styles.shopSummaryCard, { backgroundColor: colors.surface, borderColor: colors.surfaceVariant }]}>
                <View style={styles.shopSummaryRow}>
                  <View>
                    <Text style={[styles.shopSummaryTitle, { color: colors.onSurface }]}>
                      {currentShoppingList.title}
                    </Text>
                    <Text style={[styles.shopSummarySubtitle, { color: colors.outline }]}>
                      {shoppingMetrics.checked} of {shoppingMetrics.total} items bought
                      {shoppingMetrics.estimatedTotal > 0 ? ` • Est. $${shoppingMetrics.estimatedTotal.toFixed(2)}` : ''}
                      {shoppingMetrics.budget > 0 ? ` / Budget $${shoppingMetrics.budget.toFixed(2)}` : ''}
                    </Text>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {shoppingMetrics.checked > 0 ? (
                      <TouchableOpacity
                        style={[styles.smallPillBtn, { backgroundColor: '#DC262618' }]}
                        onPress={handleClearCompletedShopItems}
                      >
                        <Text style={{ color: '#DC2626', fontSize: 11, fontWeight: '700' }}>Clear Done</Text>
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity
                      style={[styles.smallActionBtn, { backgroundColor: colors.primary }]}
                      onPress={handleOpenAddShopItem}
                    >
                      <Text style={[styles.smallActionBtnText, { color: colors.onPrimary }]}>+ Add Item</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Progress Bar */}
                {shoppingMetrics.total > 0 ? (
                  <View style={[styles.shopProgressBarBg, { backgroundColor: colors.surfaceVariant }]}>
                    <View
                      style={[
                        styles.shopProgressBarFill,
                        {
                          backgroundColor: colors.primary,
                          width: `${Math.round((shoppingMetrics.checked / shoppingMetrics.total) * 100)}%`,
                        },
                      ]}
                    />
                  </View>
                ) : null}
              </View>

              {/* Quick Add Chips */}
              <View style={styles.quickAddChipsRow}>
                <Text style={[styles.quickAddLabel, { color: colors.outline }]}>Quick add:</Text>
                {[
                  { name: 'Milk', cat: 'Dairy' },
                  { name: 'Eggs', cat: 'Dairy' },
                  { name: 'Bread', cat: 'Bakery' },
                  { name: 'Apples', cat: 'Produce' },
                  { name: 'Chicken', cat: 'Meat' },
                  { name: 'Coffee', cat: 'Pantry' },
                ].map(q => (
                  <TouchableOpacity
                    key={q.name}
                    style={[styles.quickChipBtn, { backgroundColor: colors.surfaceVariant }]}
                    onPress={() => handleQuickAddShopItem(q.name, q.cat)}
                  >
                    <Text style={[styles.quickChipText, { color: colors.onSurface }]}>+ {q.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Items List */}
              <FlatList
                data={currentShoppingList.items || []}
                keyExtractor={item => item.id}
                contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 60 }}
                renderItem={({ item }) => (
                  <View
                    style={[
                      styles.shopItemCard,
                      { backgroundColor: colors.surface, borderColor: colors.surfaceVariant },
                    ]}
                  >
                    <TouchableOpacity
                      style={[
                        styles.taskCheckbox,
                        item.isChecked ? { backgroundColor: colors.primary, borderColor: colors.primary } : null,
                      ]}
                      onPress={() => handleToggleShoppingItem(item.id)}
                    >
                      {item.isChecked ? <Text style={styles.taskCheckMark}>✓</Text> : null}
                    </TouchableOpacity>

                    <View style={{ flex: 1, paddingLeft: 12 }}>
                      <Text
                        style={[
                          styles.shopItemTitle,
                          { color: colors.onSurface },
                          item.isChecked && styles.strikethroughText,
                        ]}
                      >
                        {item.name}
                      </Text>
                      <View style={styles.shopItemMetaRow}>
                        <View style={[styles.miniBadge, { backgroundColor: colors.surfaceVariant }]}>
                          <Text style={[styles.miniBadgeText, { color: colors.outline }]}>Qty: {item.quantity}</Text>
                        </View>
                        {item.category ? (
                          <View style={[styles.miniBadge, { backgroundColor: colors.primary + '14' }]}>
                            <Text style={[styles.miniBadgeText, { color: colors.primary }]}>{item.category}</Text>
                          </View>
                        ) : null}
                        {item.price ? (
                          <Text style={[styles.shopItemPriceText, { color: colors.outline }]}>
                            ${item.price.toFixed(2)}
                          </Text>
                        ) : null}
                      </View>
                    </View>

                    <TouchableOpacity onPress={() => handleRemoveShoppingItem(item.id)} style={styles.deleteIconTouch}>
                      <Text style={{ color: '#DC2626', fontSize: 16, fontWeight: '700' }}>✕</Text>
                    </TouchableOpacity>
                  </View>
                )}
                ListEmptyComponent={
                  <View style={[styles.emptyCardContainer, { backgroundColor: colors.surface, borderColor: colors.surfaceVariant }]}>
                    <Text style={[styles.emptyCardTitle, { color: colors.onSurface }]}>Empty shopping list</Text>
                    <Text style={[styles.emptyCardBody, { color: colors.outline }]}>
                      Tap "+ Add Item" or one of the quick suggestions above.
                    </Text>
                  </View>
                }
              />
            </View>
          ) : (
            <View style={[styles.emptyCardContainer, { backgroundColor: colors.surface, margin: 16, borderColor: colors.surfaceVariant }]}>
              <Text style={[styles.emptyCardTitle, { color: colors.onSurface }]}>No Shopping Lists</Text>
              <Text style={[styles.emptyCardBody, { color: colors.outline }]}>
                Create your first shared family shopping list with "+ New List".
              </Text>
            </View>
          )}
        </View>
      ) : null}

      {/* ===================================================================== */}
      {/* 5. SHARED NOTES VIEW */}
      {/* ===================================================================== */}
      {tab === 'NOTES' ? (
        <View style={styles.tabContentContainer}>
          {/* Search & Add Bar */}
          <View style={styles.notesTopActionBar}>
            <TextInput
              style={[
                styles.noteSearchInputField,
                { color: colors.onSurface, backgroundColor: colors.surface, borderColor: colors.surfaceVariant },
              ]}
              placeholder={lang === 'bn' ? 'নোট অনুসন্ধান করুন...' : 'Search shared notes...'}
              placeholderTextColor={colors.outline}
              value={noteSearchQuery}
              onChangeText={setNoteSearchQuery}
            />
            <TouchableOpacity
              style={[styles.smallActionBtn, { backgroundColor: colors.primary }]}
              onPress={handleOpenAddNote}
            >
              <Text style={[styles.smallActionBtnText, { color: colors.onPrimary }]}>+ Note</Text>
            </TouchableOpacity>
          </View>

          <FlatList
            data={filteredNotes}
            keyExtractor={item => item.id}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 60 }}
            renderItem={({ item }) => (
              <View
                style={[
                  styles.noteDetailCard,
                  { backgroundColor: colors.surface, borderColor: colors.surfaceVariant },
                ]}
              >
                <View style={styles.noteCardTopBar}>
                  <TouchableOpacity onPress={() => handleTogglePinNote(item.id)} style={styles.pinTouch}>
                    <Text style={[styles.pinIconText, { opacity: item.isPinned ? 1 : 0.25 }]}>📌</Text>
                  </TouchableOpacity>

                  <TouchableOpacity style={{ flex: 1 }} onPress={() => handleOpenEditNote(item)}>
                    <Text style={[styles.noteCardTitle, { color: colors.onSurface }]}>{item.title}</Text>
                    <Text style={[styles.noteCardTimestamp, { color: colors.outline }]}>
                      Updated {formatDateLabel(item.updatedAt)}
                    </Text>
                  </TouchableOpacity>

                  <View style={styles.cardActionsCol}>
                    <TouchableOpacity onPress={() => handleOpenEditNote(item)} style={styles.textActionBtn}>
                      <Text style={[styles.textActionBtnLabel, { color: colors.primary }]}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => handleDeleteNote(item.id)} style={styles.textActionBtn}>
                      <Text style={[styles.textActionBtnLabel, { color: '#DC2626' }]}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {item.body ? (
                  <TouchableOpacity onPress={() => handleOpenEditNote(item)}>
                    <Text style={[styles.noteBodyTextSnippet, { color: colors.onSurface }]} numberOfLines={3}>
                      {item.body}
                    </Text>
                  </TouchableOpacity>
                ) : null}

                {/* Attachment Pill */}
                {item.attachmentUri ? (
                  <TouchableOpacity
                    style={[styles.attachmentPillCard, { backgroundColor: colors.surfaceVariant }]}
                    onPress={() => handleOpenAttachment(item.attachmentUri)}
                  >
                    <Text style={{ fontSize: 14 }}>📎</Text>
                    <View style={{ flex: 1, paddingLeft: 8 }}>
                      <Text style={[styles.attachmentNameText, { color: colors.primary }]} numberOfLines={1}>
                        {item.attachmentName || 'Attached Document'}
                      </Text>
                      <Text style={[styles.attachmentSizeText, { color: colors.outline }]}>
                        {((item.attachmentSize || 1024) / 1024).toFixed(1)} KB • Tap to view
                      </Text>
                    </View>
                  </TouchableOpacity>
                ) : null}
              </View>
            )}
            ListEmptyComponent={
              <View style={[styles.emptyCardContainer, { backgroundColor: colors.surface, borderColor: colors.surfaceVariant }]}>
                <Text style={[styles.emptyCardTitle, { color: colors.onSurface }]}>No shared notes</Text>
                <Text style={[styles.emptyCardBody, { color: colors.outline }]}>
                  Keep Wi-Fi passwords, emergency contacts, or instructions handy with "+ Note".
                </Text>
              </View>
            }
          />
        </View>
      ) : null}

      {/* ===================================================================== */}
      {/* MODAL: CUSTOM DATE & TIME PICKER */}
      {/* ===================================================================== */}
      <Modal visible={isDateTimePickerVisible} transparent animationType="fade">
        <View style={styles.modalOverlayBackdrop}>
          <View style={[styles.dateTimeModalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalHeadingText, { color: colors.onSurface }]}>
              {lang === 'bn' ? 'তারিখ ও সময় নির্বাচন' : 'Select Date & Time'}
            </Text>

            {/* Quick Date Presets */}
            <Text style={[styles.inputFieldLabel, { color: colors.outline, marginTop: 4 }]}>Date</Text>
            <View style={styles.presetDateRow}>
              {[
                { label: 'Today', days: 0 },
                { label: 'Tomorrow', days: 1 },
                { label: 'In 2 Days', days: 2 },
                { label: 'Next Week', days: 7 },
              ].map(opt => {
                const targetD = new Date();
                targetD.setDate(targetD.getDate() + opt.days);
                const isSelected = isSameDay(pickerTargetDate, targetD);
                return (
                  <TouchableOpacity
                    key={opt.label}
                    style={[
                      styles.dateTimePresetChip,
                      { backgroundColor: colors.surfaceVariant },
                      isSelected && { backgroundColor: colors.primary },
                    ]}
                    onPress={() => setPickerTargetDate(targetD)}
                  >
                    <Text
                      style={[
                        styles.dateTimePresetText,
                        { color: isSelected ? colors.onPrimary : colors.onSurface },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Selected Date Readout with +/- Day Stepper */}
            <View style={[styles.stepperContainerRow, { backgroundColor: colors.surfaceVariant }]}>
              <TouchableOpacity
                style={styles.stepperArrowBtn}
                onPress={() => {
                  const d = new Date(pickerTargetDate);
                  d.setDate(d.getDate() - 1);
                  setPickerTargetDate(d);
                }}
              >
                <Text style={[styles.stepperArrowText, { color: colors.primary }]}>‹ Prev Day</Text>
              </TouchableOpacity>

              <Text style={[styles.stepperDateLabel, { color: colors.onSurface }]}>
                {pickerTargetDate.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}
              </Text>

              <TouchableOpacity
                style={styles.stepperArrowBtn}
                onPress={() => {
                  const d = new Date(pickerTargetDate);
                  d.setDate(d.getDate() + 1);
                  setPickerTargetDate(d);
                }}
              >
                <Text style={[styles.stepperArrowText, { color: colors.primary }]}>Next Day ›</Text>
              </TouchableOpacity>
            </View>

            {/* Time Selector: Hours (1-12) & AM/PM */}
            <Text style={[styles.inputFieldLabel, { color: colors.outline, marginTop: 12 }]}>Time (Hour)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 42, marginVertical: 4 }}>
              {[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(h => {
                const isSelected = pickerHour === h;
                return (
                  <TouchableOpacity
                    key={h}
                    style={[
                      styles.hourPillBtn,
                      { backgroundColor: colors.surfaceVariant },
                      isSelected && { backgroundColor: colors.primary },
                    ]}
                    onPress={() => setPickerHour(h)}
                  >
                    <Text style={[styles.hourPillText, { color: isSelected ? colors.onPrimary : colors.onSurface }]}>
                      {h}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Minutes & AM/PM Toggle */}
            <View style={styles.minutesAmpmRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.inputFieldLabel, { color: colors.outline }]}>Minutes</Text>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
                  {[0, 15, 30, 45].map(m => {
                    const isSelected = pickerMinute === m;
                    return (
                      <TouchableOpacity
                        key={m}
                        style={[
                          styles.minutePillBtn,
                          { backgroundColor: colors.surfaceVariant },
                          isSelected && { backgroundColor: colors.primary },
                        ]}
                        onPress={() => setPickerMinute(m)}
                      >
                        <Text style={[styles.minutePillText, { color: isSelected ? colors.onPrimary : colors.onSurface }]}>
                          :{m < 10 ? `0${m}` : m}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={{ width: 110 }}>
                <Text style={[styles.inputFieldLabel, { color: colors.outline }]}>Period</Text>
                <View style={styles.ampmToggleWrap}>
                  <TouchableOpacity
                    style={[
                      styles.ampmBtn,
                      !pickerIsPm && { backgroundColor: colors.primary },
                    ]}
                    onPress={() => setPickerIsPm(false)}
                  >
                    <Text style={{ color: !pickerIsPm ? colors.onPrimary : colors.outline, fontWeight: '700', fontSize: 12 }}>AM</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.ampmBtn,
                      pickerIsPm && { backgroundColor: colors.primary },
                    ]}
                    onPress={() => setPickerIsPm(true)}
                  >
                    <Text style={{ color: pickerIsPm ? colors.onPrimary : colors.outline, fontWeight: '700', fontSize: 12 }}>PM</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            {/* Modal Actions */}
            <View style={styles.modalButtonsFooter}>
              <TouchableOpacity
                style={styles.modalDismissBtn}
                onPress={() => setIsDateTimePickerVisible(false)}
              >
                <Text style={{ color: colors.outline, fontWeight: '700' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSubmitBtn, { backgroundColor: colors.primary }]}
                onPress={handleConfirmDateTimePicker}
              >
                <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>Confirm Time</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ===================================================================== */}
      {/* MODAL: EVENT CREATE / EDIT */}
      {/* ===================================================================== */}
      <Modal visible={isEventModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          style={styles.modalOverlayBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.formModalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalHeadingText, { color: colors.onSurface }]}>
              {editingEventId ? (lang === 'bn' ? 'ইভেন্ট সম্পাদনা' : 'Edit Event') : (lang === 'bn' ? 'নতুন ইভেন্ট সূচি' : 'Schedule Event')}
            </Text>

            <Text style={[styles.inputFieldLabel, { color: colors.outline }]}>Event Title</Text>
            <TextInput
              style={[
                styles.modalTextInputField,
                { color: colors.onSurface, borderColor: colors.surfaceVariant, backgroundColor: colors.surfaceVariant },
              ]}
              placeholder="e.g. Grandma's 75th Birthday Dinner"
              placeholderTextColor={colors.outline}
              value={eventTitle}
              onChangeText={setEventTitle}
            />

            {/* Category Selector */}
            <Text style={[styles.inputFieldLabel, { color: colors.outline, marginTop: 10 }]}>Category</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 40, marginVertical: 4 }}>
              {[
                { type: CalendarEventType.GENERAL, label: 'General' },
                { type: CalendarEventType.FAMILY_GATHERING, label: 'Gathering' },
                { type: CalendarEventType.BIRTHDAY, label: 'Birthday' },
                { type: CalendarEventType.MEDICAL_APPOINTMENT, label: 'Medical' },
                { type: CalendarEventType.ANNIVERSARY, label: 'Anniversary' },
              ].map(cat => {
                const isSelected = eventType === cat.type;
                const dotColor = getCategoryColor(cat.type);
                return (
                  <TouchableOpacity
                    key={cat.type}
                    style={[
                      styles.categorySelectPill,
                      { backgroundColor: colors.surfaceVariant },
                      isSelected && { backgroundColor: dotColor, borderColor: dotColor },
                    ]}
                    onPress={() => setEventType(cat.type)}
                  >
                    <View style={[styles.miniDot, { backgroundColor: isSelected ? '#fff' : dotColor }]} />
                    <Text style={[styles.categorySelectText, { color: isSelected ? '#fff' : colors.onSurface }]}>
                      {cat.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Date & Time Trigger */}
            <Text style={[styles.inputFieldLabel, { color: colors.outline, marginTop: 10 }]}>Date & Start Time</Text>
            <TouchableOpacity
              style={[styles.dateTimeTriggerBtn, { backgroundColor: colors.surfaceVariant, borderColor: colors.surfaceVariant }]}
              onPress={() => openCustomDateTimePicker(eventStartEpoch, epoch => setEventStartEpoch(epoch))}
            >
              <Text style={[styles.dateTimeTriggerText, { color: colors.primary }]}>
                📅 {formatDateLabel(eventStartEpoch)} at {formatTime(eventStartEpoch)}
              </Text>
              <Text style={[styles.dateTimeTriggerHint, { color: colors.outline }]}>Change ›</Text>
            </TouchableOpacity>

            {/* Duration Selector */}
            <Text style={[styles.inputFieldLabel, { color: colors.outline, marginTop: 10 }]}>Duration</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginVertical: 4 }}>
              {[
                { mins: 30, label: '30m' },
                { mins: 60, label: '1 hour' },
                { mins: 90, label: '1.5 hrs' },
                { mins: 120, label: '2 hours' },
              ].map(d => (
                <TouchableOpacity
                  key={d.mins}
                  style={[
                    styles.minutePillBtn,
                    { backgroundColor: colors.surfaceVariant },
                    eventDurationMins === d.mins && { backgroundColor: colors.primary },
                  ]}
                  onPress={() => setEventDurationMins(d.mins)}
                >
                  <Text style={[styles.minutePillText, { color: eventDurationMins === d.mins ? colors.onPrimary : colors.onSurface }]}>
                    {d.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Recurrence Selector */}
            <Text style={[styles.inputFieldLabel, { color: colors.outline, marginTop: 10 }]}>Repeat</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginVertical: 4 }}>
              {(['NONE', 'DAILY', 'WEEKLY', 'MONTHLY'] as const).map(r => (
                <TouchableOpacity
                  key={r}
                  style={[
                    styles.minutePillBtn,
                    { backgroundColor: colors.surfaceVariant },
                    eventRecurrence === r && { backgroundColor: colors.primary },
                  ]}
                  onPress={() => setEventRecurrence(r)}
                >
                  <Text style={[styles.minutePillText, { color: eventRecurrence === r ? colors.onPrimary : colors.onSurface }]}>
                    {r === 'NONE' ? 'Never' : r.charAt(0) + r.slice(1).toLowerCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Description */}
            <Text style={[styles.inputFieldLabel, { color: colors.outline, marginTop: 10 }]}>Description (Optional)</Text>
            <TextInput
              style={[
                styles.modalTextInputField,
                { color: colors.onSurface, borderColor: colors.surfaceVariant, backgroundColor: colors.surfaceVariant, height: 50 },
              ]}
              placeholder="Location, details, what to bring..."
              placeholderTextColor={colors.outline}
              value={eventDesc}
              onChangeText={setEventDesc}
            />

            <View style={styles.modalButtonsFooter}>
              <TouchableOpacity style={styles.modalDismissBtn} onPress={() => setIsEventModalVisible(false)}>
                <Text style={{ color: colors.outline, fontWeight: '700' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSubmitBtn, { backgroundColor: colors.primary }]}
                onPress={handleSaveEvent}
              >
                <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>Save Event</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ===================================================================== */}
      {/* MODAL: TASK CREATE / EDIT */}
      {/* ===================================================================== */}
      <Modal visible={isTaskModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          style={styles.modalOverlayBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.formModalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalHeadingText, { color: colors.onSurface }]}>
              {editingTaskId ? (lang === 'bn' ? 'কাজ সম্পাদনা' : 'Edit Task') : (lang === 'bn' ? 'নতুন পারিবারিক কাজ' : 'New Task')}
            </Text>

            <Text style={[styles.inputFieldLabel, { color: colors.outline }]}>Task Title</Text>
            <TextInput
              style={[
                styles.modalTextInputField,
                { color: colors.onSurface, borderColor: colors.surfaceVariant, backgroundColor: colors.surfaceVariant },
              ]}
              placeholder="e.g. Service the air conditioner / Clean garage"
              placeholderTextColor={colors.outline}
              value={taskTitle}
              onChangeText={setTaskTitle}
            />

            {/* Priority Selector */}
            <Text style={[styles.inputFieldLabel, { color: colors.outline, marginTop: 10 }]}>Priority</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginVertical: 4 }}>
              {[
                { id: 'HIGH', label: 'High', color: '#DC2626' },
                { id: 'MED', label: 'Medium', color: '#D97706' },
                { id: 'LOW', label: 'Low', color: '#16A34A' },
              ].map(p => {
                const isSelected = taskPriority === p.id;
                return (
                  <TouchableOpacity
                    key={p.id}
                    style={[
                      styles.minutePillBtn,
                      { flex: 1, backgroundColor: colors.surfaceVariant },
                      isSelected && { backgroundColor: p.color },
                    ]}
                    onPress={() => setTaskPriority(p.id as any)}
                  >
                    <Text style={[styles.minutePillText, { color: isSelected ? '#fff' : colors.onSurface }]}>
                      {p.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Due Date Trigger */}
            <Text style={[styles.inputFieldLabel, { color: colors.outline, marginTop: 10 }]}>Due Date</Text>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TouchableOpacity
                style={[styles.dateTimeTriggerBtn, { flex: 1, backgroundColor: colors.surfaceVariant, borderColor: colors.surfaceVariant }]}
                onPress={() => openCustomDateTimePicker(taskDueEpoch || Date.now(), epoch => setTaskDueEpoch(epoch))}
              >
                <Text style={[styles.dateTimeTriggerText, { color: colors.primary }]}>
                  {taskDueEpoch ? `📅 Due ${formatDateLabel(taskDueEpoch)} at ${formatTime(taskDueEpoch)}` : 'No Due Date (Tap to set)'}
                </Text>
              </TouchableOpacity>
              {taskDueEpoch ? (
                <TouchableOpacity onPress={() => setTaskDueEpoch(null)} style={{ padding: 6 }}>
                  <Text style={{ color: colors.outline, fontWeight: 'bold' }}>✕ Clear</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Assign to Family Member */}
            {familyMembers.length > 0 ? (
              <>
                <Text style={[styles.inputFieldLabel, { color: colors.outline, marginTop: 10 }]}>Assign to Member</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 38, marginVertical: 4 }}>
                  <TouchableOpacity
                    style={[
                      styles.minutePillBtn,
                      { backgroundColor: colors.surfaceVariant, marginRight: 6 },
                      !taskAssigneeId ? { backgroundColor: colors.primary } : null,
                    ]}
                    onPress={() => setTaskAssigneeId('')}
                  >
                    <Text style={[styles.minutePillText, { color: !taskAssigneeId ? colors.onPrimary : colors.onSurface }]}>
                      Unassigned
                    </Text>
                  </TouchableOpacity>

                  {familyMembers.map(m => {
                    const isSelected = taskAssigneeId === m.id;
                    return (
                      <TouchableOpacity
                        key={m.id}
                        style={[
                          styles.minutePillBtn,
                          { backgroundColor: colors.surfaceVariant, marginRight: 6 },
                          isSelected ? { backgroundColor: colors.primary } : null,
                        ]}
                        onPress={() => setTaskAssigneeId(m.id)}
                      >
                        <Text style={[styles.minutePillText, { color: isSelected ? colors.onPrimary : colors.onSurface }]}>
                          👤 {m.fullName || m.familyNickname}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </>
            ) : null}

            {/* Subtasks Section */}
            <Text style={[styles.inputFieldLabel, { color: colors.outline, marginTop: 10 }]}>
              Subtasks ({taskSubtasks.length})
            </Text>
            {taskSubtasks.map(s => (
              <View key={s.id} style={styles.modalSubtaskRow}>
                <Text style={[styles.modalSubtaskTitle, { color: colors.onSurface }]}>• {s.title}</Text>
                <TouchableOpacity onPress={() => handleRemoveSubtaskFromModal(s.id)}>
                  <Text style={{ color: '#DC2626', fontWeight: 'bold' }}>✕</Text>
                </TouchableOpacity>
              </View>
            ))}

            <View style={styles.modalSubtaskAddRow}>
              <TextInput
                style={[
                  styles.modalSubtaskInput,
                  { color: colors.onSurface, borderColor: colors.surfaceVariant, backgroundColor: colors.surfaceVariant },
                ]}
                placeholder="Add a checklist item / step..."
                placeholderTextColor={colors.outline}
                value={newSubtaskInput}
                onChangeText={setNewSubtaskInput}
              />
              <TouchableOpacity
                style={[styles.smallActionBtn, { backgroundColor: colors.primary }]}
                onPress={handleAddSubtaskToModal}
              >
                <Text style={[styles.smallActionBtnText, { color: colors.onPrimary }]}>+ Add</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.modalButtonsFooter}>
              <TouchableOpacity style={styles.modalDismissBtn} onPress={() => setIsTaskModalVisible(false)}>
                <Text style={{ color: colors.outline, fontWeight: '700' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSubmitBtn, { backgroundColor: colors.primary }]}
                onPress={handleSaveTask}
              >
                <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>Save Task</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ===================================================================== */}
      {/* MODAL: NEW SHOPPING LIST */}
      {/* ===================================================================== */}
      <Modal visible={isShoppingListModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          style={styles.modalOverlayBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.formModalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalHeadingText, { color: colors.onSurface }]}>New Shopping List</Text>

            <Text style={[styles.inputFieldLabel, { color: colors.outline }]}>List Name</Text>
            <TextInput
              style={[
                styles.modalTextInputField,
                { color: colors.onSurface, borderColor: colors.surfaceVariant, backgroundColor: colors.surfaceVariant },
              ]}
              placeholder="e.g. Weekly Groceries / Weekend BBQ / Meds"
              placeholderTextColor={colors.outline}
              value={newShoppingListTitle}
              onChangeText={setNewShoppingListTitle}
            />

            <Text style={[styles.inputFieldLabel, { color: colors.outline, marginTop: 10 }]}>Estimated Budget (Optional)</Text>
            <TextInput
              style={[
                styles.modalTextInputField,
                { color: colors.onSurface, borderColor: colors.surfaceVariant, backgroundColor: colors.surfaceVariant },
              ]}
              placeholder="e.g. 50.00"
              placeholderTextColor={colors.outline}
              keyboardType="numeric"
              value={newShoppingListBudget}
              onChangeText={setNewShoppingListBudget}
            />

            {/* Quick Suggestions */}
            <Text style={[styles.inputFieldLabel, { color: colors.outline, marginTop: 10 }]}>Templates</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 4 }}>
              {['Weekly Groceries', 'Pharmacy & Meds', 'Hardware & Home', 'Party Supplies'].map(tName => (
                <TouchableOpacity
                  key={tName}
                  style={[styles.minutePillBtn, { backgroundColor: colors.surfaceVariant }]}
                  onPress={() => setNewShoppingListTitle(tName)}
                >
                  <Text style={[styles.minutePillText, { color: colors.onSurface }]}>+ {tName}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.modalButtonsFooter}>
              <TouchableOpacity style={styles.modalDismissBtn} onPress={() => setIsShoppingListModalVisible(false)}>
                <Text style={{ color: colors.outline, fontWeight: '700' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSubmitBtn, { backgroundColor: colors.primary }]}
                onPress={handleCreateShoppingList}
              >
                <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>Create List</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ===================================================================== */}
      {/* MODAL: ADD SHOPPING ITEM */}
      {/* ===================================================================== */}
      <Modal visible={isAddShoppingItemModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          style={styles.modalOverlayBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.formModalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalHeadingText, { color: colors.onSurface }]}>Add Shopping Item</Text>

            <Text style={[styles.inputFieldLabel, { color: colors.outline }]}>Item Name</Text>
            <TextInput
              style={[
                styles.modalTextInputField,
                { color: colors.onSurface, borderColor: colors.surfaceVariant, backgroundColor: colors.surfaceVariant },
              ]}
              placeholder="e.g. Whole Milk / Olive Oil / Apples"
              placeholderTextColor={colors.outline}
              value={shopItemName}
              onChangeText={setShopItemName}
            />

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.inputFieldLabel, { color: colors.outline }]}>Quantity</Text>
                <TextInput
                  style={[
                    styles.modalTextInputField,
                    { color: colors.onSurface, borderColor: colors.surfaceVariant, backgroundColor: colors.surfaceVariant },
                  ]}
                  placeholder="1"
                  placeholderTextColor={colors.outline}
                  value={shopItemQty}
                  onChangeText={setShopItemQty}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.inputFieldLabel, { color: colors.outline }]}>Est. Price ($)</Text>
                <TextInput
                  style={[
                    styles.modalTextInputField,
                    { color: colors.onSurface, borderColor: colors.surfaceVariant, backgroundColor: colors.surfaceVariant },
                  ]}
                  placeholder="0.00"
                  placeholderTextColor={colors.outline}
                  keyboardType="numeric"
                  value={shopItemPrice}
                  onChangeText={setShopItemPrice}
                />
              </View>
            </View>

            {/* Category Selector */}
            <Text style={[styles.inputFieldLabel, { color: colors.outline, marginTop: 10 }]}>Aisle / Category</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 38, marginVertical: 4 }}>
              {['Produce', 'Dairy', 'Bakery', 'Meat', 'Pantry', 'Household', 'Health', 'Other'].map(cat => {
                const isSelected = shopItemCategory === cat;
                return (
                  <TouchableOpacity
                    key={cat}
                    style={[
                      styles.minutePillBtn,
                      { backgroundColor: colors.surfaceVariant, marginRight: 6 },
                      isSelected && { backgroundColor: colors.primary },
                    ]}
                    onPress={() => setShopItemCategory(cat)}
                  >
                    <Text style={[styles.minutePillText, { color: isSelected ? colors.onPrimary : colors.onSurface }]}>
                      {cat}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.modalButtonsFooter}>
              <TouchableOpacity style={styles.modalDismissBtn} onPress={() => setIsAddShoppingItemModalVisible(false)}>
                <Text style={{ color: colors.outline, fontWeight: '700' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSubmitBtn, { backgroundColor: colors.primary }]}
                onPress={handleSaveShopItem}
              >
                <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>Add Item</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ===================================================================== */}
      {/* MODAL: NOTE CREATE / EDIT */}
      {/* ===================================================================== */}
      <Modal visible={isNoteModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          style={styles.modalOverlayBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.formModalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalHeadingText, { color: colors.onSurface }]}>
              {editingNoteId ? 'Edit Shared Note' : 'New Shared Note'}
            </Text>

            <Text style={[styles.inputFieldLabel, { color: colors.outline }]}>Note Title</Text>
            <TextInput
              style={[
                styles.modalTextInputField,
                { color: colors.onSurface, borderColor: colors.surfaceVariant, backgroundColor: colors.surfaceVariant },
              ]}
              placeholder="e.g. Home Wi-Fi details / Emergency contacts"
              placeholderTextColor={colors.outline}
              value={noteTitle}
              onChangeText={setNoteTitle}
            />

            <Text style={[styles.inputFieldLabel, { color: colors.outline, marginTop: 10 }]}>Content</Text>
            <TextInput
              style={[
                styles.modalTextInputField,
                {
                  color: colors.onSurface,
                  borderColor: colors.surfaceVariant,
                  backgroundColor: colors.surfaceVariant,
                  height: 100,
                  textAlignVertical: 'top',
                },
              ]}
              placeholder="Type shared instructions or notes here..."
              placeholderTextColor={colors.outline}
              multiline
              value={noteBody}
              onChangeText={setNoteBody}
            />

            {/* Attachment Button */}
            <TouchableOpacity
              style={[styles.attachFileBtn, { backgroundColor: colors.surfaceVariant, borderColor: colors.primary }]}
              onPress={handlePickNoteAttachment}
            >
              <Text style={[styles.attachFileBtnText, { color: colors.primary }]}>
                📎 {noteAttachment ? `Attached: ${noteAttachment.fileName}` : 'Attach Document or Image'}
              </Text>
            </TouchableOpacity>

            {noteAttachment ? (
              <View style={[styles.attachmentPreviewStrip, { backgroundColor: colors.surfaceVariant }]}>
                <Text style={[styles.attachmentPreviewTitle, { color: colors.onSurface }]}>
                  {noteAttachment.fileName} ({((noteAttachment.fileSize || 0) / 1024).toFixed(1)} KB)
                </Text>
                <TouchableOpacity onPress={() => setNoteAttachment(null)}>
                  <Text style={{ color: '#DC2626', fontWeight: 'bold' }}>✕ Remove</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <View style={styles.modalButtonsFooter}>
              <TouchableOpacity style={styles.modalDismissBtn} onPress={() => setIsNoteModalVisible(false)}>
                <Text style={{ color: colors.outline, fontWeight: '700' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSubmitBtn, { backgroundColor: colors.primary }]}
                onPress={handleSaveNote}
              >
                <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>Save Note</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};

// =============================================================================
// Apple Reminders & Calendar-Grade Styles
// =============================================================================
const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  contentScroll: {
    flex: 1,
    padding: 14,
  },
  tabContentContainer: {
    flex: 1,
  },

  // Top Segmented Pill Bar
  tabBarContainer: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.06)',
  },
  tabScrollTrack: {
    paddingHorizontal: 12,
    gap: 6,
  },
  tabPillBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tabPillText: {
    fontSize: 12.5,
    fontWeight: '600',
  },

  // 1. Hub
  hubGreetingCard: {
    borderRadius: 18,
    borderWidth: 1.5,
    borderTopWidth: 4,
    padding: 18,
    marginBottom: 14,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 6,
    elevation: 3,
  },
  hubDateText: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  hubTitleText: {
    fontSize: 22,
    fontWeight: '800',
    marginTop: 2,
    letterSpacing: -0.3,
  },
  hubStatsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  hubStatChip: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  hubStatNum: {
    fontSize: 20,
    fontWeight: '800',
  },
  hubStatLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    marginTop: 1,
  },
  cardSection: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
  },
  cardSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  cardSectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  cardSectionSubtitle: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  smallActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  smallActionBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  timelineItem: {
    borderLeftWidth: 3,
    paddingLeft: 10,
    paddingVertical: 6,
    marginBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  timelineTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  timelineTime: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  timelineDesc: {
    fontSize: 11,
    marginTop: 2,
  },
  actionIconBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  actionIconText: {
    fontSize: 11,
    fontWeight: '700',
  },
  cardEmptyPlaceholder: {
    fontSize: 12,
    fontStyle: 'italic',
    paddingVertical: 8,
  },
  hubTaskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
  },
  checkboxHollow: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
  },
  hubTaskTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3,
  },
  miniBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  miniBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  miniDueText: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  hubShopItemsContainer: {
    marginTop: 4,
  },
  hubShopItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    gap: 10,
  },
  hubShopItemText: {
    fontSize: 13,
    fontWeight: '600',
  },
  strikethroughText: {
    textDecorationLine: 'line-through',
    opacity: 0.45,
  },

  // 2. Calendar
  calendarContainerCard: {
    borderRadius: 18,
    borderWidth: 1.5,
    borderTopWidth: 3.5,
    padding: 14,
    marginBottom: 12,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 5,
    elevation: 3,
  },
  calendarNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  calNavArrow: {
    padding: 6,
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navArrowSymbol: {
    fontSize: 22,
    fontWeight: 'bold',
  },
  calMonthTitleWrap: {
    flex: 1,
    alignItems: 'center',
  },
  calMonthTitleText: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  todayJumpBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  todayJumpText: {
    fontSize: 11,
    fontWeight: '800',
  },
  weekdayLabelsRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekdayCol: {
    flex: 1,
    alignItems: 'center',
  },
  weekdayLabelText: {
    fontSize: 11,
    fontWeight: '800',
  },
  calendarGrid: {
    width: '100%',
  },
  calendarWeekRow: {
    flexDirection: 'row',
    width: '100%',
    marginVertical: 2,
  },
  calCell: {
    flex: 1,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 1,
  },
  calCellText: {
    fontSize: 13,
  },
  cellDotsRow: {
    flexDirection: 'row',
    gap: 2,
    marginTop: 2,
    height: 4,
  },
  cellDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  quickPresetStrip: {
    flexDirection: 'row',
    marginBottom: 12,
    maxHeight: 38,
  },
  presetStripChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 1,
    marginRight: 8,
  },
  presetDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  presetStripText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  agendaHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    marginTop: 4,
  },
  agendaHeaderTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  agendaHeaderSub: {
    fontSize: 11,
    marginTop: 1,
  },
  agendaHeaderActions: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  agendaModeToggle: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
  },
  agendaModeToggleText: {
    fontSize: 11,
    fontWeight: '700',
  },
  eventDetailCard: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginBottom: 8,
    alignItems: 'center',
    overflow: 'hidden',
  },
  eventAccentBar: {
    width: 4,
    height: '100%',
    borderRadius: 2,
  },
  eventTitleText: {
    fontSize: 14,
    fontWeight: '700',
  },
  eventTimeText: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
  },
  categoryPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  categoryMiniPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  categoryMiniPillText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  eventDescriptionText: {
    fontSize: 11,
    flex: 1,
  },
  cardActionsCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  textActionBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  textActionBtnLabel: {
    fontSize: 11,
    fontWeight: '700',
  },

  // 3. Tasks
  remindersMetricGrid: {
    flexDirection: 'row',
    gap: 8,
    padding: 14,
  },
  reminderMetricTile: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: 10,
    alignItems: 'center',
  },
  reminderMetricNum: {
    fontSize: 18,
    fontWeight: '800',
  },
  reminderMetricLabel: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2,
    textTransform: 'uppercase',
  },
  taskActionBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  taskSectionHeading: {
    fontSize: 15,
    fontWeight: '800',
  },
  taskRowCard: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1.5,
    borderTopWidth: 2.5,
    padding: 12,
    marginBottom: 8,
    alignItems: 'flex-start',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  taskCheckbox: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  taskCheckMark: {
    color: '#fff',
    fontSize: 11,
    fontWeight: 'bold',
  },
  taskTitleHeadline: {
    fontSize: 14,
    fontWeight: '700',
  },
  taskDescSnippet: {
    fontSize: 11.5,
    marginTop: 2,
    lineHeight: 16,
  },
  taskMetaBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
    alignItems: 'center',
  },
  priorityBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  priorityBadgeDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  priorityBadgeLabel: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  taskDueDateBadge: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  assigneePill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  assigneePillText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  subtasksContainer: {
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
  },
  subtasksProgressHeader: {
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 4,
    textTransform: 'uppercase',
  },
  subtaskItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 3,
  },
  subtaskCheckbox: {
    width: 14,
    height: 14,
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtaskItemTitle: {
    fontSize: 12,
    fontWeight: '500',
  },

  // 4. Shopping
  shoppingListStrip: {
    paddingVertical: 8,
  },
  shoppingListTab: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    marginRight: 8,
  },
  shoppingListTabText: {
    fontSize: 12,
    fontWeight: '700',
  },
  shoppingListAddTab: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    marginRight: 16,
    justifyContent: 'center',
  },
  shoppingListAddTabText: {
    fontSize: 12,
    fontWeight: '800',
  },
  shopSummaryCard: {
    marginHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginBottom: 8,
  },
  shopSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  shopSummaryTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  shopSummarySubtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  shopProgressBarBg: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    marginTop: 10,
  },
  shopProgressBarFill: {
    height: '100%',
    borderRadius: 2,
  },
  quickAddChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: 16,
    marginVertical: 6,
  },
  quickAddLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  quickChipBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  quickChipText: {
    fontSize: 11,
    fontWeight: '600',
  },
  shopItemCard: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 6,
    alignItems: 'center',
  },
  shopItemTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  shopItemMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3,
  },
  shopItemPriceText: {
    fontSize: 11,
    fontWeight: '600',
  },
  deleteIconTouch: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  smallPillBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    justifyContent: 'center',
  },

  // 5. Notes
  notesTopActionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  noteSearchInputField: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 7,
    fontSize: 12.5,
    minHeight: 38,
  },
  noteDetailCard: {
    borderRadius: 14,
    borderWidth: 1.5,
    borderTopWidth: 3,
    padding: 14,
    marginBottom: 8,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  noteCardTopBar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  pinTouch: {
    paddingRight: 8,
    paddingTop: 1,
  },
  pinIconText: {
    fontSize: 14,
  },
  noteCardTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  noteCardTimestamp: {
    fontSize: 10,
    marginTop: 1,
  },
  noteBodyTextSnippet: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 6,
  },
  attachmentPillCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    borderRadius: 8,
    marginTop: 8,
  },
  attachmentNameText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  attachmentSizeText: {
    fontSize: 9.5,
  },

  // Empty State
  emptyCardContainer: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  emptyCardTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  emptyCardBody: {
    fontSize: 11.5,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 16,
  },

  // Modals & DatePicker
  modalOverlayBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 18,
  },
  dateTimeModalCard: {
    borderRadius: 18,
    padding: 18,
    elevation: 8,
  },
  formModalCard: {
    borderRadius: 18,
    padding: 18,
    elevation: 8,
  },
  modalHeadingText: {
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 12,
    letterSpacing: -0.2,
  },
  inputFieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 4,
  },
  modalTextInputField: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    minHeight: 40,
  },
  presetDateRow: {
    flexDirection: 'row',
    gap: 6,
    marginVertical: 4,
  },
  dateTimePresetChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    alignItems: 'center',
  },
  dateTimePresetText: {
    fontSize: 11,
    fontWeight: '700',
  },
  stepperContainerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 8,
    borderRadius: 10,
    marginVertical: 8,
  },
  stepperArrowBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  stepperArrowText: {
    fontSize: 12,
    fontWeight: '700',
  },
  stepperDateLabel: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  hourPillBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    marginRight: 6,
    alignItems: 'center',
  },
  hourPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  minutesAmpmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 10,
  },
  minutePillBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: 'center',
  },
  minutePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  ampmToggleWrap: {
    flexDirection: 'row',
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.06)',
    padding: 2,
    marginTop: 4,
  },
  ampmBtn: {
    flex: 1,
    paddingVertical: 5,
    alignItems: 'center',
    borderRadius: 6,
  },
  modalButtonsFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 18,
  },
  modalDismissBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    justifyContent: 'center',
  },
  modalSubmitBtn: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 8,
    justifyContent: 'center',
  },
  categorySelectPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    marginRight: 6,
  },
  miniDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  categorySelectText: {
    fontSize: 11,
    fontWeight: '700',
  },
  dateTimeTriggerBtn: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginVertical: 4,
  },
  dateTimeTriggerText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  dateTimeTriggerHint: {
    fontSize: 12,
    fontWeight: '600',
  },
  modalSubtaskRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 3,
    paddingHorizontal: 4,
  },
  modalSubtaskTitle: {
    fontSize: 12,
    fontWeight: '600',
  },
  modalSubtaskAddRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
    alignItems: 'center',
  },
  modalSubtaskInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 12,
    minHeight: 36,
  },
  attachFileBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 12,
    marginTop: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachFileBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  attachmentPreviewStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 8,
    borderRadius: 8,
    marginTop: 6,
  },
  attachmentPreviewTitle: {
    fontSize: 11,
    fontWeight: '600',
  },
});
