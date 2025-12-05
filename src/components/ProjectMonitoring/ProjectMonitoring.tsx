import React from 'react';
import { Card, Row, Col, Progress, Typography, Tag } from 'antd';
import { UserOutlined, ClockCircleOutlined, CreditCardOutlined, DollarOutlined } from '@ant-design/icons';

const { Title, Text } = Typography;

// 定义任务项类型
interface TaskItem {
  type: 'Complete' | 'Error' | 'Working' | 'Await';
  title: string;
  time: string;
  cost: string;
  progress: number;
  progressTotal: number;
}

// 模拟数据
const taskData: TaskItem[] = [
  { type: 'Complete', title: 'FE_1 Agent No.2', time: 'Time: 1h', cost: 'Cost: $ 5', progress: 1, progressTotal: 4 },
  { type: 'Error', title: 'BE_1 Agent No.3', time: 'Time: 1h 30mins', cost: 'Cost: $ 55', progress: 15, progressTotal: 60 },
  { type: 'Working', title: 'PM_1 Agent No.5', time: 'Time: 5mins', cost: 'Cost: $ 27', progress: 2, progressTotal: 4 },
  { type: 'Await', title: 'QA_1 Agent No.4', time: 'Time: 40mins', cost: 'Cost: $ 46', progress: 0, progressTotal: 10 },
  { type: 'Complete', title: 'FE_1 Agent No.6', time: 'Time: 20mins', cost: 'Cost: $ 5', progress: 2, progressTotal: 6 },
  { type: 'Error', title: 'BE_1 Agent No.7', time: 'Time: 50mins', cost: 'Cost: $ 155', progress: 10, progressTotal: 20 },
  { type: 'Working', title: 'PM_1 Agent No.8', time: 'Time: 2mins', cost: 'Cost: $ 15', progress: 2, progressTotal: 4 },
  { type: 'Await', title: 'QA_1 Agent No.9', time: 'Time: 20mins', cost: 'Cost: $ 1', progress: 2, progressTotal: 4 },
];
export interface Message {
  id: string
  type: 'user' | 'assistant'
  content: string
}

export interface Requirement {
  id: string
  content: string
  type: '需求' | '交付标准'
  deliveryStandards?: string[]
}
export interface ProjectMonitoringProps {
  messages: Message[]
  requirements: Requirement[]
  className?: string
}
// 项目监控页面组件
export function ProjectMonitoring({
  // messages,
  // requirements,
  // className,
}: ProjectMonitoringProps) {
  const getTaskTag = (type: TaskItem['type']) => {
    switch (type) {
      case 'Complete':
        return <Tag color="success">{type}</Tag>;
      case 'Error':
        return <Tag color="error">{type}</Tag>;
      case 'Working':
        return <Tag color="info">{type}</Tag>;
      case 'Await':
        return <Tag color="warning">{type}</Tag>;
      default:
        return <Tag>{type}</Tag>;
    }
  };

  return (
    <div style={{ padding: '20px', background: '#f0f2f5' }}>
      <Title level={4} style={{ marginBottom: '20px' }}>工作页面_项目监控</Title>
      
      {/* 顶部统计卡片 */}
      <Card style={{ marginBottom: '20px' }}>
        <Row gutter={[32, 16]} align="middle">
          <Col>
            <Text strong style={{ fontSize: '16px' }}>Member</Text>
            <div style={{ fontSize: '24px', marginTop: '8px' }}>
              8 <Tag color="magenta" size="small">M</Tag>
            </div>
          </Col>
          <Col>
            <Text strong style={{ fontSize: '16px' }}>Run Time</Text>
            <div style={{ fontSize: '24px', marginTop: '8px' }}>1h16mins</div>
          </Col>
          <Col>
            <Text strong style={{ fontSize: '16px' }}>Credits Usage</Text>
            <div style={{ fontSize: '24px', marginTop: '8px' }}>13,878</div>
          </Col>
          <Col>
            <Text strong style={{ fontSize: '16px' }}>Cost</Text>
            <div style={{ fontSize: '24px', marginTop: '8px' }}>$1,788</div>
          </Col>
          <Col>
            <Text strong style={{ fontSize: '16px' }}>Progress</Text>
            <div style={{ marginTop: '8px', width: '120px' }}>
              <Progress percent={77} showInfo={false} />
              <Text style={{ fontSize: '12px', marginTop: '4px', display: 'block' }}>(77/100)</Text>
            </div>
          </Col>
        </Row>
      </Card>

      {/* 任务列表卡片 */}
      <Row gutter={[16, 16]}>
        {taskData.map((task, index) => (
          <Col key={index} span={6}>
            <Card>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                {getTaskTag(task.type)}
              </div>
              <Text strong>{task.title}</Text>
              <div style={{ marginTop: '8px', fontSize: '12px' }}>
                <Text><ClockCircleOutlined style={{ fontSize: '12px' }} /> {task.time}</Text>
              </div>
              <div style={{ marginTop: '4px', fontSize: '12px' }}>
                <Text><DollarOutlined style={{ fontSize: '12px' }} /> {task.cost}</Text>
              </div>
              <div style={{ marginTop: '8px' }}>
                <Progress 
                  percent={(task.progress / task.progressTotal) * 100} 
                  showInfo={false} 
                  strokeWidth={6} 
                />
                <Text style={{ fontSize: '12px', marginTop: '4px', display: 'block' }}>
                  Progress: {task.progress}/{task.progressTotal}
                </Text>
              </div>
            </Card>
          </Col>
        ))}
      </Row>
    </div>
  );
};

export default ProjectMonitoring;